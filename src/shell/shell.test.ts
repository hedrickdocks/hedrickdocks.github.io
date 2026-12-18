import { describe, expect, it } from 'vitest';
import { HOME, buildFileSystem, displayPath, resolvePath, type DirNode, type FileNode, type VFS } from '../fs/vfs';
import { commonPrefix, escapeHtml, isSafeUrl, renderMarkdown, shellQuote, urlLink } from '../utils/text';
import { parse } from './parser';
import { MAX_CHAIN_SEGMENTS, MAX_INPUT_LENGTH, Shell, type ShellHost, type ShellIO } from './shell';

function setup(inGUI = false) {
  const out: string[] = [];
  const calls: string[] = [];
  const io: ShellIO = {
    print: (t) => out.push(t),
    html: (h) => out.push(h),
    clear: () => (out.length = 0),
  };
  const host: ShellHost = {
    inGUI,
    startGUI: () => calls.push('startGUI'),
    logout: () => calls.push('logout'),
    reboot: () => calls.push('reboot'),
    shutdown: () => calls.push('shutdown'),
    openFile: (p) => (calls.push(`open:${p}`), inGUI),
    openApp: (id) => (calls.push(`app:${id}`), inGUI),
  };
  const shell = new Shell(buildFileSystem(), io, host);
  return { shell, out, calls, text: () => out.join('\n') };
}

describe('parser', () => {
  it('splits arguments and respects quotes', () => {
    expect(parse(`echo "hello world" 'a b' c\\ d`)).toEqual([{ argv: ['echo', 'hello world', 'a b', 'c d'], op: ';' }]);
  });
  it('splits chains on ; and &&', () => {
    expect(parse('cd x && ls; pwd').map((s) => [s.argv[0], s.op])).toEqual([
      ['cd', ';'],
      ['ls', '&&'],
      ['pwd', ';'],
    ]);
  });
  it('keeps empty quoted args', () => {
    expect(parse(`echo ""`)[0].argv).toEqual(['echo', '']);
  });
});

describe('paths', () => {
  it('resolves ~, . and ..', () => {
    expect(resolvePath('/', '~')).toBe(HOME);
    expect(resolvePath(HOME, '../..')).toBe('/');
    expect(resolvePath(HOME, './Projects/../Documents')).toBe(`${HOME}/Documents`);
    expect(resolvePath('/etc', '/home//guest/')).toBe(HOME);
  });
  it('displays home as ~', () => {
    expect(displayPath(HOME)).toBe('~');
    expect(displayPath(`${HOME}/Projects`)).toBe('~/Projects');
    expect(displayPath('/etc')).toBe('/etc');
  });
});

describe('shell', () => {
  it('reports unknown commands', async () => {
    const { shell, text } = setup();
    expect(await shell.execute('foobar')).toBe(127);
    expect(text()).toContain('command not found');
  });

  it('navigates and prints files', async () => {
    const { shell, text } = setup();
    await shell.execute('cd Projects');
    expect(shell.promptPath).toBe('~/Projects');
    await shell.execute('cat pelos.md');
    expect(text()).toContain('# PelOS');
    await shell.execute('cd');
    expect(shell.cwd).toBe(HOME);
  });

  it('stops && chains on failure', async () => {
    const { shell } = setup();
    await shell.execute('cd nope && cd Projects');
    expect(shell.cwd).toBe(HOME);
  });

  it('cd into a file fails', async () => {
    const { shell, text } = setup();
    expect(await shell.execute('cd about.txt')).toBe(1);
    expect(text()).toContain('Not a directory');
  });

  it('hides dotfiles unless -a', async () => {
    const { shell, out } = setup();
    await shell.execute('ls');
    expect(out.join()).not.toContain('.secret');
    await shell.execute('ls -a');
    expect(out.join()).toContain('.secret');
  });

  it('startx asks the host to start the GUI (TTY only)', async () => {
    const tty = setup(false);
    await tty.shell.execute('startx');
    expect(tty.calls).toContain('startGUI');

    const gui = setup(true);
    expect(await gui.shell.execute('startx')).toBe(1);
    expect(gui.calls).not.toContain('startGUI');
  });

  it('records history without consecutive duplicates', async () => {
    const { shell } = setup();
    await shell.execute('pwd');
    await shell.execute('pwd');
    await shell.execute('ls');
    expect(shell.history).toEqual(['pwd', 'ls']);
  });

  it('every visible command runs without throwing', async () => {
    const { shell } = setup();
    for (const c of shell.commandList) {
      if (['startx', 'exit', 'reboot', 'shutdown'].includes(c.name)) continue;
      await expect(shell.execute(c.name)).resolves.toBeTypeOf('number');
    }
  });

  it('never puts raw user input into HTML output', async () => {
    const out: string[] = [];
    const { shell } = setup();
    (shell.io as { html: (h: string) => void }).html = (h) => out.push(h);
    for (const cmd of ['help <img>', 'projects <img>', 'cat <img>', 'ls <img>', 'cowsay <img>']) await shell.execute(cmd);
    expect(out.join()).not.toContain('<img');
  });
});

describe('completion', () => {
  it('completes commands', () => {
    const { shell } = setup();
    expect(shell.complete('neo').value).toBe('neofetch ');
    expect(shell.complete('c').options).toEqual(expect.arrayContaining(['cat', 'cd', 'clear']));
  });
  it('completes paths', () => {
    const { shell } = setup();
    expect(shell.complete('cd Pro').value).toBe('cd Projects/');
    expect(shell.complete('cat Projects/pel').value).toBe('cat Projects/pelos.md ');
  });
});

describe('text utils', () => {
  it('escapes html', () => {
    expect(escapeHtml('<a href="x">&</a>')).toBe('&lt;a href=&quot;x&quot;&gt;&amp;&lt;/a&gt;');
  });
  it('finds common prefixes', () => {
    expect(commonPrefix(['about', 'abort', 'abc'])).toBe('ab');
  });
  it('renders markdown safely', () => {
    const html = renderMarkdown('# Hi\n\n- **bold** item\n\n<script>x</script> [link](javascript:alert(1))');
    expect(html).toContain('<h1>Hi</h1>');
    expect(html).toContain('<strong>bold</strong>');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain('href="javascript');
  });
});

function snapshotVfs(fs: VFS): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (path: string) => {
    for (const node of fs.list(path, true)) {
      const child = `${path === '/' ? '' : path}/${node.name}`;
      if (node.type === 'dir') {
        out[child] = '<dir>';
        walk(child);
      } else {
        out[child] = `${node.kind}:${node.url ?? ''}:${node.content}`;
      }
    }
  };
  walk('/');
  return out;
}

describe('security & filesystem integrity', () => {
  it('freezes VFS against runtime writeFile, mkdir, Map, and property mutation', () => {
    const { shell } = setup();
    expect(shell.fs.isFrozen).toBe(true);
    expect(() => shell.fs.writeFile(`${HOME}/pwn.txt`, 'x')).toThrow(/EROFS/);
    expect(() => shell.fs.mkdir(`${HOME}/pwn`)).toThrow(/EROFS/);

    const homeDir = shell.fs.get(HOME) as DirNode;
    expect(() => homeDir.children.set('pwn', { type: 'file', name: 'pwn', kind: 'text', content: 'x' })).toThrow(/EROFS/);
    expect(() => homeDir.children.delete('about.txt')).toThrow(/EROFS/);
    expect(() => homeDir.children.clear()).toThrow(/EROFS/);

    const aboutFile = shell.fs.get(`${HOME}/about.txt`) as FileNode;
    expect(() => {
      aboutFile.content = 'hacked';
    }).toThrow(TypeError);
  });

  it('blocks guest write, redirection, editor, and privilege escalation commands without modifying VFS', async () => {
    const { shell } = setup();
    const before = snapshotVfs(shell.fs);
    const attacks = [
      'rm -rf /',
      'rm about.txt',
      'touch pwn.txt',
      'mkdir pwn',
      'rmdir Projects',
      'mv about.txt x',
      'cp about.txt x',
      'chmod 777 about.txt',
      'chown root about.txt',
      'ln -s /etc/hostname x',
      'tee about.txt',
      'dd if=/dev/zero of=about.txt',
      'truncate -s 0 about.txt',
      'shred about.txt',
      'nano about.txt',
      'vi about.txt',
      'vim about.txt',
      'sudo rm -rf /',
      'su root',
      'apt install nmap',
      'echo hacked > about.txt',
      'echo hacked >> about.txt',
      'echo hacked>about.txt',
      'cat /etc/hostname > ~/about.txt',
    ];
    for (const cmd of attacks) {
      expect(await shell.execute(cmd), `expected non-zero exit for: ${cmd}`).not.toBe(0);
    }
    expect(snapshotVfs(shell.fs)).toEqual(before);
  });

  it('resists prototype-chain lookups and path traversal escapes', async () => {
    const { shell } = setup();
    for (const cmd of [
      '__proto__',
      'constructor',
      'toString',
      'hasOwnProperty',
      'cd __proto__',
      'cat constructor',
      'ls __proto__',
      'help constructor',
      'man __proto__',
      'projects __proto__',
    ]) {
      expect(await shell.execute(cmd)).not.toBe(0);
    }
    await shell.execute('cd ../../../../../../../..');
    expect(shell.cwd).toBe('/');
  });

  it('sanitizes dangerous URLs, preserves safe URLs with underscores, and quotes shell args', () => {
    expect(isSafeUrl('https://hedrickdocks.github.io')).toBe(true);
    expect(isSafeUrl('mailto:hello@example.com')).toBe(true);
    expect(isSafeUrl('/resume.pdf')).toBe(true);
    expect(isSafeUrl('javascript:alert(1)')).toBe(false);
    expect(isSafeUrl('JAVASCRIPT:alert(1)')).toBe(false);
    expect(isSafeUrl('data:text/html,<script>alert(1)</script>')).toBe(false);
    expect(isSafeUrl('vbscript:msgbox(1)')).toBe(false);
    expect(isSafeUrl('//evil.example.com/x')).toBe(false);
    expect(isSafeUrl('https://example.com\n/x')).toBe(false);

    expect(urlLink('//evil.example.com/x', 'bad')).toContain('href="#"');
    expect(shellQuote('my file; rm -rf /')).toBe(`'my file; rm -rf /'`);

    const md = renderMarkdown(
      '[repo](https://github.com/hedrickdocks/my_cool_repo) [doc](https://example.com/_a_/_b_) [evil](//evil.com) [xss](javascript:alert(1))',
    );
    expect(md).toContain('href="https://github.com/hedrickdocks/my_cool_repo"');
    expect(md).toContain('href="https://example.com/_a_/_b_"');
    expect(md).not.toContain('<em>');
    expect(md).not.toContain('//evil.com');
    expect(md).not.toContain('javascript:');
  });

  it('enforces input length and command chain bounds', async () => {
    const { shell, text } = setup();
    expect(await shell.execute('a'.repeat(MAX_INPUT_LENGTH + 1))).toBe(1);
    expect(text()).toContain('command line too long');

    const chain = Array.from({ length: MAX_CHAIN_SEGMENTS + 4 }, () => 'pwd').join('; ');
    expect(await shell.execute(chain)).toBe(1);
    expect(text()).toContain('too many chained commands');
  });
});
