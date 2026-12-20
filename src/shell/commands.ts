import { education, experience, os, profile, projects, skills, socials } from '../content/profile';
import { HOME, basename, displayPath, type FsNode } from '../fs/vfs';
import { cmdLink, escapeHtml, formatUptime, shellQuote, span, urlLink } from '../utils/text';
import type { Category, Command, CommandContext } from './shell';

export const bootTime = Date.now();

const err = (ctx: CommandContext, msg: string): number => {
  ctx.io.print(msg, 't-error');
  return 1;
};

function fileLink(path: string, node: FsNode): string {
  const rel = shellQuote(displayPath(path));
  if (node.type === 'dir') return cmdLink(`cd ${rel} && ls`, node.name + '/', 't-dir');
  if (node.kind === 'pdf') return cmdLink(`open ${rel}`, node.name, 't-file t-pdf');
  return cmdLink(`cat ${rel}`, node.name, node.name.startsWith('.') ? 't-file t-hidden' : 't-file');
}

const PELOS_LOGO = [
  '        .-"""""-.       ',
  "      .'  _____  '.     ",
  '     /   |  __ \\   \\    ',
  '    |    | |__) |   |   ',
  '    |    |  ___/    |   ',
  '    |    | |        |   ',
  '     \\   |_|       /    ',
  "      '.         .'     ",
  "        '-.....-'       ",
];

const FORTUNES = [
  'There are only two hard things in Computer Science: cache invalidation, naming things, and off-by-one errors.',
  'It works on my machine. ¯\\_(ツ)_/¯',
  'First, solve the problem. Then, write the code. — John Johnson',
  'Talk is cheap. Show me the code. — Linus Torvalds',
  'Weeks of coding can save you hours of planning.',
  'A good programmer looks both ways before crossing a one-way street.',
  'Programs must be written for people to read, and only incidentally for machines to execute. — Harold Abelson',
  'Simplicity is prerequisite for reliability. — Edsger W. Dijkstra',
  'Make it work, make it right, make it fast. — Kent Beck',
  'Any fool can write code that a computer can understand. Good programmers write code that humans can understand. — Martin Fowler',
  'Premature optimization is the root of all evil. — Donald Knuth',
  'Debugging is twice as hard as writing the code in the first place. — Brian W. Kernighan',
  'Code never lies, comments sometimes do. — Ron Jeffries',
  'Deleted code is debugged code. — Jeff Sickel',
  'Before software can be reusable it first has to be usable. — Ralph Johnson',
  '99 little bugs in the code, 99 little bugs. Take one down, patch it around… 127 little bugs in the code.',
  'Documentation is like sex: when it is good, it is very, very good; and when it is bad, it is better than nothing. — Dick Brandon',
  'To understand recursion, one must first understand recursion.',
  'There is no place like 127.0.0.1.',
  'Linux is only free if your time has no value. — Jamie Zawinski',
  'Always code as if the guy who ends up maintaining your code will be a violent psychopath who knows where you live. — John Woods',
  'Walking on water and developing software from a specification are easy if both are frozen. — Edward V. Berard',
  'In theory, there is no difference between theory and practice. In practice, there is. — Yogi Berra',
  'A SQL query walks into a bar, walks up to two tables and asks: "Can I join you?"',
];

export const commands: Command[] = [
  {
    name: 'help',
    summary: 'List all available commands',
    category: 'System',
    aliases: ['?'],
    run(args, ctx) {
      const { io, shell } = ctx;
      if (args[0]) {
        const cmd = shell.find(args[0]);
        if (!cmd) return err(ctx, `help: no help topics match '${args[0]}'`);
        io.print(`${cmd.usage ?? cmd.name}\n    ${cmd.summary}`);
        return;
      }
      const order: Category[] = ['Portfolio', 'Files', 'System', 'Session', 'Fun'];
      const rows: string[] = [`${span('t-bold', `${os.name} shell (pelsh) — available commands`)}`, ''];
      for (const cat of order) {
        const list = shell.commandList.filter((c) => c.category === cat);
        rows.push(span('t-heading', cat));
        for (const c of list) {
          const name = cmdLink(c.name);
          const pad = ' '.repeat(Math.max(1, 13 - c.name.length));
          rows.push(`  ${name}${pad}${escapeHtml(c.summary)}`);
        }
        rows.push('');
      }
      rows.push(`Tip: click any ${span('t-cmd-demo', 'highlighted')} command, use ${span('t-key', 'Tab')} to autocomplete and ${span('t-key', '↑/↓')} for history.`);
      io.html(rows.join('\n'));
    },
  },
  {
    name: 'whoami',
    summary: 'Who are you? (and who am I?)',
    category: 'Portfolio',
    run(_a, { io }) {
      io.print(profile.username);
      io.html(`…but you're probably wondering who <em>I</em> am. Try ${cmdLink('about')}.`);
    },
  },
  {
    name: 'about',
    summary: 'Learn about me',
    category: 'Portfolio',
    run(_a, { io, host }) {
      io.html(
        [
          span('t-heading', profile.fullName),
          `${span('t-accent', profile.title)} · ${escapeHtml(profile.location)}`,
          '',
          escapeHtml(profile.summary),
          '',
          ...profile.highlights.map((h) => `  ${span('t-accent', '•')} ${escapeHtml(h)}`),
          '',
          `Next: ${cmdLink('skills')}  ${cmdLink('projects')}  ${cmdLink('experience')}  ${cmdLink('contact')}`,
        ].join('\n'),
      );
      if (host.inGUI) host.openApp('about');
    },
  },
  {
    name: 'skills',
    summary: 'Technologies I work with',
    category: 'Portfolio',
    run(_a, { io }) {
      const width = Math.max(...Object.keys(skills).map((k) => k.length));
      io.html(
        Object.entries(skills)
          .map(([g, items]) => `${span('t-heading', g.padEnd(width))}  ${items.map((i) => span('t-tag', i)).join(' ')}`)
          .join('\n'),
      );
    },
  },
  {
    name: 'projects',
    summary: 'Things I have built',
    usage: 'projects [name]',
    category: 'Portfolio',
    run(args, ctx) {
      const { io, host } = ctx;
      if (args[0]) {
        const p = projects.find((x) => x.slug === args[0] || x.name.toLowerCase() === args.join(' ').toLowerCase());
        if (!p) return err(ctx, `projects: no project named '${args.join(' ')}'`);
        io.html(
          [
            `${span('t-heading', p.name)} ${span('t-dim', `(${p.year})`)}`,
            span('t-accent', p.tagline),
            '',
            escapeHtml(p.description),
            '',
            `Tech:  ${p.tech.map((t) => span('t-tag', t)).join(' ')}`,
            p.github ? `Code:  ${urlLink(p.github)}` : '',
            p.demo ? `Demo:  ${urlLink(p.demo)}` : '',
          ]
            .filter((l) => l !== '')
            .join('\n'),
        );
        return;
      }
      const width = Math.max(...projects.map((p) => p.slug.length));
      io.html(
        [
          span('t-bold', `${projects.length} projects`) + span('t-dim', '  (click one for details)'),
          '',
          ...projects.map(
            (p) =>
              `  ${cmdLink(`projects ${shellQuote(p.slug)}`, p.slug)}${' '.repeat(width - p.slug.length + 2)}${escapeHtml(p.tagline)}`,
          ),
        ].join('\n'),
      );
      if (host.inGUI) host.openApp('projects');
    },
  },
  {
    name: 'experience',
    summary: 'Work history and education',
    category: 'Portfolio',
    run(_a, { io }) {
      const rows: string[] = [span('t-heading', 'Experience')];
      for (const e of experience) {
        rows.push(`  ${span('t-bold', e.role)} @ ${span('t-accent', e.company)} ${span('t-dim', e.period)}`);
        for (const p of e.points) rows.push(`    • ${escapeHtml(p)}`);
      }
      rows.push('', span('t-heading', 'Education'));
      for (const e of education) {
        rows.push(`  ${span('t-bold', e.degree)} — ${escapeHtml(e.school)} ${span('t-dim', e.period)}`);
        for (const p of e.points ?? []) rows.push(`    • ${escapeHtml(p)}`);
      }
      io.html(rows.join('\n'));
    },
  },
  {
    name: 'resume',
    summary: 'View or download my resume',
    category: 'Portfolio',
    aliases: ['cv'],
    run(_a, { io, host, fs }) {
      const path = `${HOME}/Documents/resume.pdf`;
      io.html(`📄 Resume: ${urlLink(os.resumeUrl, 'resume.pdf')} ${span('t-dim', '(opens in a new tab)')}`);
      if (host.inGUI) host.openFile(path, fs.get(path)!);
    },
  },
  {
    name: 'contact',
    summary: 'How to reach me',
    category: 'Portfolio',
    aliases: ['socials'],
    run(_a, { io, host }) {
      const width = Math.max(...socials.map((s) => s.label.length));
      io.html(socials.map((s) => `  ${span('t-heading', s.label.padEnd(width))}  ${urlLink(s.url, s.handle)}`).join('\n'));
      if (host.inGUI) host.openApp('contact');
    },
  },

  {
    name: 'ls',
    summary: 'List directory contents',
    usage: 'ls [-a] [path]',
    category: 'Files',
    aliases: ['dir', 'll'],
    run(args, { io, shell, fs }) {
      const all = args.some((a) => /^-\w*a/.test(a));
      const target = args.find((a) => !a.startsWith('-')) ?? '.';
      const found = shell.lookup('ls', target);
      if (!found) return 1;
      if (found.node.type === 'file') {
        io.html(fileLink(found.path, found.node));
        return;
      }
      const items = fs.list(found.path, all);
      if (!items.length) return;
      const base = found.path === '/' ? '' : found.path;
      io.html(items.map((n) => fileLink(`${base}/${n.name}`, n)).join('  '));
    },
  },
  {
    name: 'cd',
    summary: 'Change directory',
    usage: 'cd [path]',
    category: 'Files',
    run(args, ctx) {
      const found = ctx.shell.lookup('cd', args[0] ?? '~');
      if (!found) return 1;
      if (found.node.type !== 'dir') return err(ctx, `cd: ${args[0]}: Not a directory`);
      ctx.shell.cwd = found.path;
    },
  },
  {
    name: 'pwd',
    summary: 'Print working directory',
    category: 'Files',
    run(_a, { io, shell }) {
      io.print(shell.cwd);
    },
  },
  {
    name: 'cat',
    summary: 'Print a file',
    usage: 'cat <file>',
    category: 'Files',
    run(args, ctx) {
      if (!args.length) return err(ctx, 'cat: missing file operand. Try: cat about.txt');
      let code = 0;
      for (const a of args) {
        const found = ctx.shell.lookup('cat', a);
        if (!found) { code = 1; continue; }
        if (found.node.type === 'dir') { code = err(ctx, `cat: ${a}: Is a directory`); continue; }
        if (found.node.kind === 'pdf') {
          ctx.io.html(`cat: ${escapeHtml(a)}: binary file. Try ${cmdLink(`open ${displayPath(found.path)}`)}`);
          continue;
        }
        ctx.io.print(found.node.content);
      }
      return code;
    },
  },
  {
    name: 'tree',
    summary: 'Show the directory tree',
    usage: 'tree [path]',
    category: 'Files',
    run(args, { io, shell, fs }) {
      const found = shell.lookup('tree', args[0] ?? '.');
      if (!found) return 1;
      const lines: string[] = [cmdLink(`cd ${shellQuote(displayPath(found.path))} && ls`, displayPath(found.path), 't-dir')];
      let dirs = 0;
      let files = 0;
      const walk = (path: string, prefix: string) => {
        const items = fs.list(path);
        items.forEach((n, i) => {
          const last = i === items.length - 1;
          const child = `${path === '/' ? '' : path}/${n.name}`;
          lines.push(`${prefix}${last ? '└── ' : '├── '}${fileLink(child, n)}`);
          if (n.type === 'dir') {
            dirs++;
            walk(child, prefix + (last ? '    ' : '│   '));
          } else files++;
        });
      };
      walk(found.path, '');
      lines.push('', `${dirs} directories, ${files} files`);
      io.html(lines.join('\n'));
    },
  },
  {
    name: 'open',
    summary: 'Open a file with its default app',
    usage: 'open <file>',
    category: 'Files',
    aliases: ['xdg-open'],
    run(args, ctx) {
      if (!args[0]) return err(ctx, 'open: missing file operand');
      const found = ctx.shell.lookup('open', args[0]);
      if (!found) return 1;
      if (!ctx.host.openFile(found.path, found.node)) {
        return err(ctx, `open: no graphical session for '${basename(found.path)}'. Run 'startx' first.`);
      }
      ctx.io.print(`Opening ${basename(found.path)}…`, 't-dim');
    },
  },

  {
    name: 'neofetch',
    summary: 'System information',
    category: 'System',
    aliases: ['fastfetch'],
    run(_a, { io, shell, host }) {
      const w = typeof window !== 'undefined' ? `${window.innerWidth}x${window.innerHeight}` : '1920x1080';
      const info: [string, string][] = [
        ['OS', `${os.name} ${os.version} x86_64`],
        ['Host', `${profile.fullName}'s Portfolio`],
        ['Kernel', os.kernel],
        ['Uptime', formatUptime(Date.now() - bootTime)],
        ['Shell', 'pelsh 1.0'],
        ['Resolution', w],
        ['DE', host.inGUI ? 'GNOME-ish 46' : 'none (tty1)'],
        ['Terminal', host.inGUI ? 'pelos-terminal' : '/dev/tty1'],
        ['CPU', 'Coffee-powered Brain @ 3.00GHz'],
        ['Memory', '1337MiB / 16384MiB'],
        ['Role', profile.title],
      ];
      const title = `${shell.user}@${shell.hostname}`;
      const right = [span('t-accent t-bold', title), '-'.repeat(title.length), ...info.map(([k, v]) => `${span('t-accent t-bold', k)}: ${escapeHtml(v)}`)];
      right.push('', Array.from({ length: 8 }, (_v, i) => `<span class="t-swatch t-sw-${i}"></span>`).join(''));
      const rows = Math.max(PELOS_LOGO.length, right.length);
      const out: string[] = [];
      for (let i = 0; i < rows; i++) out.push(`${span('t-accent t-bold', PELOS_LOGO[i] ?? ' '.repeat(PELOS_LOGO[0].length))}  ${right[i] ?? ''}`);
      io.html(out.join('\n'));
    },
  },
  {
    name: 'clear',
    summary: 'Clear the terminal',
    category: 'System',
    aliases: ['cls'],
    run(_a, { io }) {
      io.clear();
    },
  },
  {
    name: 'history',
    summary: 'Show command history',
    category: 'System',
    run(_a, { io, shell }) {
      io.print(shell.history.map((h, i) => `${String(i + 1).padStart(4)}  ${h}`).join('\n'));
    },
  },
  {
    name: 'echo',
    summary: 'Print text',
    usage: 'echo [text...]',
    category: 'System',
    run(args, { io }) {
      io.print(args.join(' '));
    },
  },
  {
    name: 'date',
    summary: 'Show the current date and time',
    category: 'System',
    run(_a, { io }) {
      io.print(new Date().toString());
    },
  },
  {
    name: 'uname',
    summary: 'Print system information',
    usage: 'uname [-a]',
    category: 'System',
    run(args, { io, shell }) {
      io.print(args.includes('-a') ? `Linux ${shell.hostname} ${os.kernel} #1 SMP PREEMPT_DYNAMIC x86_64 GNU/Linux` : 'Linux');
    },
  },
  {
    name: 'hostname',
    summary: 'Show the system hostname',
    category: 'System',
    hidden: true,
    run(_a, { io, shell }) {
      io.print(shell.hostname);
    },
  },
  {
    name: 'settings',
    summary: 'Open Ubuntu Settings (GUI)',
    category: 'System',
    run(_a, ctx) {
      if (!ctx.host.inGUI) {
        return err(ctx, "settings: requires graphical session. Run 'startx' first.");
      }
      ctx.host.openApp('settings');
      ctx.io.print('Opening Settings…', 't-dim');
    },
  },
  {
    name: 'man',
    summary: 'Show the manual for a command',
    usage: 'man <command>',
    category: 'System',
    hidden: true,
    run(args, ctx) {
      const cmd = args[0] && ctx.shell.find(args[0]);
      if (!cmd) return err(ctx, args[0] ? `No manual entry for ${args[0]}` : 'What manual page do you want?');
      ctx.io.print(`NAME\n    ${cmd.name} - ${cmd.summary}\n\nSYNOPSIS\n    ${cmd.usage ?? cmd.name}`);
    },
  },

  {
    name: 'startx',
    summary: 'Launch the desktop (GUI)',
    category: 'Session',
    aliases: ['gui', 'desktop'],
    run(_a, ctx) {
      if (ctx.host.inGUI) return err(ctx, 'startx: X server is already running on display :0 — you are in the GUI!');
      ctx.io.print('Starting graphical session on display :0 …', 't-accent');
      ctx.host.startGUI();
    },
  },
  {
    name: 'exit',
    summary: 'Log out (or close this terminal)',
    category: 'Session',
    aliases: ['logout'],
    run(_a, { host }) {
      host.logout();
    },
  },
  {
    name: 'reboot',
    summary: 'Restart PelOS',
    category: 'Session',
    aliases: ['restart'],
    run(_a, { io, host }) {
      io.print('Rebooting…', 't-dim');
      host.reboot();
    },
  },
  {
    name: 'shutdown',
    summary: 'Power off PelOS',
    category: 'Session',
    aliases: ['poweroff', 'halt'],
    run(_a, { io, host }) {
      io.print('Powering off…', 't-dim');
      host.shutdown();
    },
  },

  {
    name: 'sudo',
    summary: 'Try to become root',
    category: 'Fun',
    run(_a, { io, shell }) {
      io.print(`[sudo] password for ${shell.user}: `);
      io.print(`${shell.user} is not in the sudoers file. This incident will be reported. 🚨`, 't-error');
      return 1;
    },
  },
  {
    name: 'rm',
    summary: 'Remove files (go on, try it)',
    category: 'Fun',
    hidden: true,
    run(args, ctx) {
      if (args.some((a) => a.includes('r')) && args.includes('/')) {
        return err(ctx, "rm: it is dangerous to operate recursively on '/'. Nice try though 😄");
      }
      return err(ctx, `rm: cannot remove '${args.filter((a) => !a.startsWith('-')).join(' ') || ''}': Read-only file system`);
    },
  },
  {
    name: 'apt',
    summary: 'Package manager',
    usage: 'apt install <package>',
    category: 'Fun',
    aliases: ['apt-get'],
    hidden: true,
    run(args, ctx) {
      if (args[0] !== 'install' || !args[1]) return err(ctx, 'Usage: apt install <package>');
      ctx.io.print('E: Could not open lock file /var/lib/dpkg/lock-frontend - open (13: Permission denied)', 't-error');
      ctx.io.print('E: Are you root? (Hint: you are not. But you can hire me instead.)', 't-error');
      return 100;
    },
  },
  {
    name: 'touch',
    aliases: ['mkdir', 'rmdir', 'mv', 'cp', 'chmod', 'chown', 'ln', 'tee', 'dd', 'truncate', 'shred', 'nano', 'vi', 'vim'],
    summary: 'Modify files (disabled in guest session)',
    category: 'Files',
    hidden: true,
    run(_a, ctx) {
      return err(ctx, 'pelsh: cannot modify filesystem: Read-only file system (guest session)');
    },
  },
  {
    name: 'su',
    summary: 'Switch user',
    category: 'Session',
    hidden: true,
    run(_a, ctx) {
      return err(ctx, 'su: Authentication failure');
    },
  },
  {
    name: 'cowsay',
    summary: 'A talking cow',
    usage: 'cowsay [text]',
    category: 'Fun',
    run(args, { io }) {
      const text = args.join(' ') || `Moo! Thanks for visiting ${os.name}.`;
      const width = Math.min(text.length + 2, 72);
      const bar = '-'.repeat(width);
      io.print([` ${'_'.repeat(width)}`, `< ${text} >`, ` ${bar}`, '        \\   ^__^', '         \\  (oo)\\_______', '            (__)\\       )\\/\\', '                ||----w |', '                ||     ||'].join('\n'));
    },
  },
  {
    name: 'fortune',
    summary: 'A random programming quote',
    category: 'Fun',
    run(_a, { io }) {
      io.print(FORTUNES[Math.floor(Math.random() * FORTUNES.length)], 't-accent');
    },
  },
];
