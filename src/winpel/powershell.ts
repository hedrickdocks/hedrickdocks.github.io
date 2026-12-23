import { education, experience, os, profile, projects, skills, socials, winOs } from '../content/profile';
import { HOME, type FsNode, type VFS } from '../fs/vfs';
import { h, sleep } from '../utils/dom';
import { cmdLink, escapeHtml, span, urlLink } from '../utils/text';

export const WIN_HOME = 'C:\\Users\\Hedrick';
export const WIN_USER = 'winpel\\hedrick';
export const WIN_HOST = 'WINPEL-PC';

export interface WinShellIO {
  print(text: string, cls?: string): HTMLElement | void;
  html(markup: string): void;
  clear(): void;
}

export interface WinShellHost {
  openApp(appId: string, arg?: string): boolean;
  openFile(vfsPath: string, node: FsNode): boolean;
  reboot(): void;
  shutdown(): void;
  close(): void;
}

export type WinDrive = 'C' | 'D';

export function vfsToWinPath(vfsPath: string, drive: WinDrive = 'C'): string {
  const norm = vfsPath.replace(/\/+/g, '/').replace(/\/$/, '') || '/';
  if (drive === 'C') {
    if (norm === HOME) return WIN_HOME;
    if (norm.startsWith(HOME + '/')) {
      return WIN_HOME + '\\' + norm.slice(HOME.length + 1).replace(/\//g, '\\');
    }
    return WIN_HOME;
  }
  return norm === '/' ? 'D:\\' : 'D:\\' + norm.slice(1).replace(/\//g, '\\');
}

export function normalizeWinPath(cwd: string, input: string): string {
  let raw = input.trim().replace(/^["']|["']$/g, '');
  if (!raw || raw === '.') return cwd;
  if (raw === '~') return WIN_HOME;
  if (raw.startsWith('~\\') || raw.startsWith('~/')) raw = WIN_HOME + '\\' + raw.slice(2);

  let drive = (cwd[0] || 'C').toUpperCase();
  let rest = '';

  const driveMatch = /^([a-zA-Z]):(?:[\\/](.*))?$/.exec(raw);
  if (driveMatch) {
    drive = driveMatch[1].toUpperCase();
    rest = driveMatch[2] ?? '';
    if (driveMatch[0].length === 2 && drive === cwd[0].toUpperCase()) {
      return cwd;
    }
  } else if (raw.startsWith('\\') || raw.startsWith('/')) {
    rest = raw.slice(1);
  } else {
    rest = cwd.slice(3) + '\\' + raw;
  }

  const segs: string[] = [];
  for (const s of rest.split(/[\\/]+/)) {
    if (!s || s === '.') continue;
    if (s === '..') segs.pop();
    else segs.push(s);
  }
  return `${drive}:\\${segs.join('\\')}`;
}

export type ResolvedWinNode =
  | { kind: 'vfs'; vfsPath: string; winPath: string; node: FsNode }
  | { kind: 'virtual-dir'; winPath: string; children: { name: string; winPath: string }[] };

function findChildCI(fs: VFS, parentPath: string, name: string): FsNode | null {
  const target = name.toLowerCase();
  for (const child of fs.list(parentPath, true)) {
    if (child.name.toLowerCase() === target) return child;
  }
  return null;
}

export function resolveWinTarget(fs: VFS, winPath: string): ResolvedWinNode | null {
  const norm = normalizeWinPath(WIN_HOME, winPath);
  const drive = norm[0].toUpperCase();
  const rel = norm.slice(3);
  const parts = rel ? rel.split('\\').filter(Boolean) : [];

  if (drive === 'C') {
    if (parts.length === 0) {
      return {
        kind: 'virtual-dir',
        winPath: 'C:\\',
        children: [{ name: 'Users', winPath: 'C:\\Users' }],
      };
    }
    if (parts[0].toLowerCase() !== 'users') return null;
    if (parts.length === 1) {
      return {
        kind: 'virtual-dir',
        winPath: 'C:\\Users',
        children: [{ name: 'Hedrick', winPath: WIN_HOME }],
      };
    }
    if (parts[1].toLowerCase() !== 'hedrick') return null;

    let vfsPath = HOME;
    const canonicalParts: string[] = [];
    for (const part of parts.slice(2)) {
      const child = findChildCI(fs, vfsPath, part);
      if (!child) return null;
      vfsPath = vfsPath === '/' ? `/${child.name}` : `${vfsPath}/${child.name}`;
      canonicalParts.push(child.name);
    }
    const node = fs.get(vfsPath);
    if (!node) return null;
    return {
      kind: 'vfs',
      vfsPath,
      winPath: canonicalParts.length ? `${WIN_HOME}\\${canonicalParts.join('\\')}` : WIN_HOME,
      node,
    };
  }

  if (drive === 'D') {
    let vfsPath = '/';
    const canonicalParts: string[] = [];
    for (const part of parts) {
      const child = findChildCI(fs, vfsPath, part);
      if (!child) return null;
      vfsPath = vfsPath === '/' ? `/${child.name}` : `${vfsPath}/${child.name}`;
      canonicalParts.push(child.name);
    }
    const node = fs.get(vfsPath);
    if (!node) return null;
    return {
      kind: 'vfs',
      vfsPath,
      winPath: canonicalParts.length ? `D:\\${canonicalParts.join('\\')}` : 'D:\\',
      node,
    };
  }

  return null;
}

export function winToVfsPath(fs: VFS, winPath: string): string | null {
  const res = resolveWinTarget(fs, winPath);
  return res?.kind === 'vfs' ? res.vfsPath : null;
}

function tokenize(line: string): string[] {
  const out: string[] = [];
  let cur = '';
  let quote: string | null = null;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quote) {
      if (ch === quote) quote = null;
      else cur += ch;
    } else if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (/\s/.test(ch)) {
      if (cur) {
        out.push(cur);
        cur = '';
      }
    } else {
      cur += ch;
    }
  }
  if (cur) out.push(cur);
  return out;
}

const COMMAND_NAMES = [
  'help',
  'dir',
  'ls',
  'cd',
  'pwd',
  'type',
  'cat',
  'tree',
  'cls',
  'clear',
  'echo',
  'date',
  'ver',
  'systeminfo',
  'whoami',
  'hostname',
  'ipconfig',
  'tasklist',
  'start',
  'about',
  'projects',
  'skills',
  'experience',
  'education',
  'resume',
  'contact',
  'restart',
  'Restart-Computer',
  'shutdown',
  'Stop-Computer',
  'exit',
];

const APP_ALIASES: Record<string, string> = {
  explorer: 'explorer',
  files: 'explorer',
  terminal: 'terminal',
  powershell: 'terminal',
  cmd: 'terminal',
  edge: 'resume',
  resume: 'resume',
  browser: 'browser',
  chrome: 'browser',
  web: 'browser',
  google: 'browser',
  notepad: 'notepad',
  settings: 'settings',
  about: 'about',
  projects: 'projects',
  contact: 'contact',
};

export class WinShell {
  cwd = WIN_HOME;
  readonly history: string[] = [];
  private readonly host: WinShellHost;

  constructor(
    private readonly fs: VFS,
    private readonly io: WinShellIO,
    host?: Partial<WinShellHost>,
  ) {
    this.host = {
      openApp: host?.openApp ?? (() => false),
      openFile: host?.openFile ?? (() => false),
      reboot: host?.reboot ?? (() => undefined),
      shutdown: host?.shutdown ?? (() => undefined),
      close: host?.close ?? (() => undefined),
    };
  }

  get prompt(): string {
    return `PS ${this.cwd}> `;
  }

  execute(rawLine: string): number {
    const line = rawLine.trim();
    if (!line) return 0;
    if (this.history[this.history.length - 1] !== line) this.history.push(line);

    if (/^[cdCD]:$/.test(line)) {
      const target = line.toUpperCase() === 'D:' ? 'D:\\' : WIN_HOME;
      this.cwd = target;
      return 0;
    }

    const parts = tokenize(line);
    const cmd = parts[0].toLowerCase();
    const args = parts.slice(1);

    switch (cmd) {
      case 'help':
      case 'get-help':
      case '?':
        this.cmdHelp();
        return 0;
      case 'dir':
      case 'ls':
      case 'gci':
      case 'get-childitem':
        return this.cmdDir(args[0]);
      case 'cd':
      case 'chdir':
      case 'sl':
      case 'set-location':
        return this.cmdCd(args[0]);
      case 'pwd':
      case 'gl':
      case 'get-location':
        this.io.print(this.cwd);
        return 0;
      case 'type':
      case 'cat':
      case 'gc':
      case 'get-content':
        return this.cmdType(args[0]);
      case 'tree':
        this.cmdTree(args[0]);
        return 0;
      case 'cls':
      case 'clear':
      case 'clear-host':
        this.io.clear();
        return 0;
      case 'echo':
      case 'write-output':
        this.io.print(args.join(' '));
        return 0;
      case 'date':
      case 'get-date':
        this.io.print(new Date().toString());
        return 0;
      case 'ver':
        this.io.print(`Microsoft ${winOs.name} [Version 10.0.${winOs.build}] (${winOs.version})`);
        return 0;
      case 'systeminfo':
        this.cmdSystemInfo();
        return 0;
      case 'whoami':
        this.io.print(WIN_USER);
        return 0;
      case 'hostname':
        this.io.print(WIN_HOST);
        return 0;
      case 'ipconfig':
        this.cmdIpconfig();
        return 0;
      case 'tasklist':
      case 'get-process':
        this.cmdTasklist();
        return 0;
      case 'start':
      case 'ii':
      case 'invoke-item':
        return this.cmdStart(args[0]);
      case 'about':
        this.cmdAbout();
        return 0;
      case 'projects':
        this.cmdProjects();
        return 0;
      case 'skills':
        this.cmdSkills();
        return 0;
      case 'experience':
      case 'education':
        this.cmdExperience();
        return 0;
      case 'resume':
        this.io.print('Opening resume.pdf in Microsoft Edge…', 'ps-accent');
        this.host.openApp('resume');
        return 0;
      case 'contact':
        this.cmdContact();
        return 0;
      case 'restart':
      case 'reboot':
      case 'restart-computer':
        this.io.print('Restarting WinPel to BIOS boot menu…', 'ps-accent');
        this.host.reboot();
        return 0;
      case 'shutdown':
      case 'poweroff':
      case 'stop-computer':
        this.io.print('Shutting down WinPel…', 'ps-dim');
        this.host.shutdown();
        return 0;
      case 'exit':
        this.host.close();
        return 0;
      default:
        this.io.print(
          `${parts[0]} : The term '${parts[0]}' is not recognized as the name of a cmdlet, function, script file, or operable program.`,
          'ps-error',
        );
        return 1;
    }
  }

  complete(input: string): { value: string; options: string[] } {
    const trimmedStart = input.trimStart();
    if (!trimmedStart) return { value: input, options: [] };
    const endsWithSpace = /\s$/.test(input);
    const tokens = tokenize(trimmedStart);

    if (tokens.length === 1 && !endsWithSpace) {
      const prefix = tokens[0].toLowerCase();
      const matches = COMMAND_NAMES.filter((c) => c.toLowerCase().startsWith(prefix));
      if (matches.length === 1) return { value: matches[0] + ' ', options: matches };
      return { value: input, options: matches };
    }

    const partial = endsWithSpace ? '' : (tokens[tokens.length - 1] ?? '');
    const sepIdx = Math.max(partial.lastIndexOf('\\'), partial.lastIndexOf('/'));
    const dirPart = sepIdx >= 0 ? partial.slice(0, sepIdx + 1) : '';
    const namePart = (sepIdx >= 0 ? partial.slice(sepIdx + 1) : partial).toLowerCase();

    const baseWin = dirPart ? normalizeWinPath(this.cwd, dirPart) : this.cwd;
    const resolved = resolveWinTarget(this.fs, baseWin);
    if (!resolved) return { value: input, options: [] };

    const names =
      resolved.kind === 'virtual-dir'
        ? resolved.children.map((c) => c.name)
        : resolved.node.type === 'dir'
          ? this.fs.list(resolved.vfsPath).map((n) => n.name)
          : [];

    const matches = names.filter((n) => n.toLowerCase().startsWith(namePart));
    if (matches.length === 1) {
      const replaced = `${dirPart}${matches[0]}`;
      const prefix = endsWithSpace ? input : input.slice(0, input.length - partial.length);
      return { value: `${prefix}${replaced}`, options: matches };
    }
    return { value: input, options: matches };
  }

  private cmdHelp(): void {
    this.io.html(
      [
        span('ps-heading', `Windows PowerShell — ${winOs.name} ${winOs.version}`),
        '',
        span('ps-accent', 'Files & Navigation'),
        `  ${cmdLink('dir')}             List directory contents (aliases: ls, gci)`,
        `  ${cmdLink('cd')} <path>       Change directory (supports C:, D:, .., ~)`,
        `  ${cmdLink('type')} <file>     Read a file (aliases: cat, gc)`,
        `  ${cmdLink('tree')}            Display folder tree`,
        `  ${cmdLink('start')} <target>  Open app or file in GUI`,
        '',
        span('ps-accent', 'System'),
        `  ${cmdLink('systeminfo')}      Display OS & BIOS dual-boot specs`,
        `  ${cmdLink('ver')}             Show Windows version`,
        `  ${cmdLink('whoami')}          Current user account`,
        `  ${cmdLink('ipconfig')}        Network interface summary`,
        `  ${cmdLink('tasklist')}        Running portfolio services`,
        `  ${cmdLink('cls')}             Clear console`,
        '',
        span('ps-accent', 'Portfolio'),
        `  ${cmdLink('about')}  ${cmdLink('projects')}  ${cmdLink('skills')}  ${cmdLink('experience')}  ${cmdLink('resume')}  ${cmdLink('contact')}`,
        '',
        span('ps-accent', 'Dual-Boot Power'),
        `  ${cmdLink('restart')}         Reboot to Solaris BIOS (switch to ${os.name})`,
        `  ${cmdLink('shutdown')}        Shut down ${winOs.name}`,
      ].join('\n'),
    );
  }

  private cmdDir(arg?: string): number {
    const targetPath = arg ? normalizeWinPath(this.cwd, arg) : this.cwd;
    const target = resolveWinTarget(this.fs, targetPath);
    if (!target) {
      this.io.print(`dir : Cannot find path '${targetPath}' because it does not exist.`, 'ps-error');
      return 1;
    }

    const lines = ['', `    Directory: ${target.winPath}`, '', 'Mode                 LastWriteTime         Name', '----                 -------------         ----'];
    const stamp = '12/20/2026   3:00 PM';

    if (target.kind === 'virtual-dir') {
      for (const child of target.children) {
        lines.push(`d-----        ${stamp}         ${cmdLink(`cd "${child.winPath}" && dir`, child.name, 't-dir')}`);
      }
      this.io.html(lines.join('\n'));
      return 0;
    }

    if (target.node.type !== 'dir') {
      lines.push(`-a----        ${stamp}         ${escapeHtml(target.node.name)}`);
      this.io.html(lines.join('\n'));
      return 0;
    }

    for (const node of this.fs.list(target.vfsPath)) {
      const childWin = target.winPath.endsWith('\\') ? `${target.winPath}${node.name}` : `${target.winPath}\\${node.name}`;
      if (node.type === 'dir') {
        lines.push(`d-----        ${stamp}         ${cmdLink(`cd "${childWin}" && dir`, node.name, 't-dir')}`);
      } else if (node.kind === 'pdf') {
        lines.push(`-a----        ${stamp}         ${cmdLink('resume', node.name, 't-file t-pdf')}`);
      } else {
        lines.push(`-a----        ${stamp}         ${cmdLink(`type "${childWin}"`, node.name, 't-file')}`);
      }
    }
    this.io.html(lines.join('\n'));
    return 0;
  }

  private cmdCd(arg?: string): number {
    if (!arg) {
      this.cwd = WIN_HOME;
      return 0;
    }
    const targetPath = normalizeWinPath(this.cwd, arg);
    const target = resolveWinTarget(this.fs, targetPath);
    if (!target) {
      this.io.print(`cd : Cannot find path '${targetPath}' because it does not exist.`, 'ps-error');
      return 1;
    }
    if (target.kind === 'vfs' && target.node.type !== 'dir') {
      this.io.print(`cd : '${targetPath}' is not a directory.`, 'ps-error');
      return 1;
    }
    this.cwd = target.winPath;
    return 0;
  }

  private cmdType(arg?: string): number {
    if (!arg) {
      this.io.print('type : Missing file operand. Usage: type <filename>', 'ps-error');
      return 1;
    }
    const targetPath = normalizeWinPath(this.cwd, arg);
    const target = resolveWinTarget(this.fs, targetPath);
    if (!target || target.kind !== 'vfs') {
      this.io.print(`type : Cannot find path '${targetPath}'.`, 'ps-error');
      return 1;
    }
    if (target.node.type === 'dir') {
      this.io.print(`type : Access to the path '${targetPath}' is denied (directory).`, 'ps-error');
      return 1;
    }
    if (target.node.kind === 'pdf') {
      this.io.print('Binary PDF file — opening in Microsoft Edge…', 'ps-accent');
      this.host.openFile(target.vfsPath, target.node);
      return 0;
    }
    this.io.print(target.node.content);
    return 0;
  }

  private cmdTree(arg?: string): void {
    const startPath = arg ? normalizeWinPath(this.cwd, arg) : this.cwd;
    const target = resolveWinTarget(this.fs, startPath);
    if (!target || (target.kind === 'vfs' && target.node.type !== 'dir')) {
      this.io.print(`Invalid path - ${startPath}`, 'ps-error');
      return;
    }
    const lines = [target.winPath];
    const walk = (vfsPath: string, prefix: string, depth: number) => {
      if (depth > 3) return;
      const items = this.fs.list(vfsPath);
      items.forEach((node, idx) => {
        const last = idx === items.length - 1;
        lines.push(`${prefix}${last ? '└── ' : '├── '}${node.name}`);
        if (node.type === 'dir') {
          const next = vfsPath === '/' ? `/${node.name}` : `${vfsPath}/${node.name}`;
          walk(next, `${prefix}${last ? '    ' : '│   '}`, depth + 1);
        }
      });
    };
    if (target.kind === 'vfs') walk(target.vfsPath, '', 0);
    else {
      for (const c of target.children) lines.push(`└── ${c.name}`);
    }
    this.io.print(lines.join('\n'));
  }

  private cmdSystemInfo(): void {
    this.io.print(
      [
        `Host Name:                 ${WIN_HOST}`,
        `OS Name:                   Microsoft ${winOs.name} ${winOs.version}`,
        `OS Version:                10.0.${winOs.build} N/A Build ${winOs.build}`,
        `Registered Owner:          ${profile.fullName}`,
        `BIOS Version:              Solaris Energy Solutions PELOPS Rev 2.06`,
        `Boot Device:               \\Device\\NVMe0M.2_1 (P1: WINPEL-NT-SSD)`,
        `Secondary OS (Dual-Boot):  ${os.name} ${os.version} (P0: PELOS-LNX-SSD -> D:\\)`,
        `Total Physical Memory:     16,384 MB`,
        `Domain:                    HEDRICKDOCKS.GITHUB.IO`,
      ].join('\n'),
    );
  }

  private cmdIpconfig(): void {
    this.io.print(
      [
        'Windows IP Configuration',
        '',
        'Wireless LAN adapter Wi-Fi:',
        '   Connection-specific DNS Suffix  . : hedrickdocks.github.io',
        '   IPv4 Address. . . . . . . . . . . : 192.168.1.11',
        '   Subnet Mask . . . . . . . . . . . : 255.255.255.0',
        '   Default Gateway . . . . . . . . . : 192.168.1.1',
      ].join('\n'),
    );
  }

  private cmdTasklist(): void {
    this.io.print(
      [
        'Image Name                     PID Session Name        Mem Usage',
        '========================= ======== ================ ============',
        'System                           4 Services              1,240 K',
        'explorer.exe                  1824 Console              94,120 K',
        'StartMenuExperienceHost.exe   2048 Console              68,400 K',
        'msedge.exe                    3112 Console             112,840 K',
        'WindowsTerminal.exe           4096 Console              41,200 K',
        'enertrack-monitor.exe         5120 Services             82,560 K',
      ].join('\n'),
    );
  }

  private cmdStart(arg?: string): number {
    if (!arg) {
      this.host.openApp('explorer');
      return 0;
    }
    if (/^https?:\/\//i.test(arg)) {
      this.io.print(`Opening ${arg} in Browser…`, 'ps-accent');
      this.host.openApp('browser', arg);
      return 0;
    }
    const appId = APP_ALIASES[arg.toLowerCase()];
    if (appId) {
      this.io.print(`Launching ${appId}…`, 'ps-accent');
      this.host.openApp(appId);
      return 0;
    }
    const target = resolveWinTarget(this.fs, normalizeWinPath(this.cwd, arg));
    if (target?.kind === 'vfs') {
      this.host.openFile(target.vfsPath, target.node);
      return 0;
    }
    this.io.print(`start : Cannot find app or path '${arg}'.`, 'ps-error');
    return 1;
  }

  private cmdAbout(): void {
    this.io.html(
      [
        span('ps-heading', profile.fullName),
        `${span('ps-accent', profile.title)} · ${escapeHtml(profile.location)}`,
        '',
        escapeHtml(profile.summary),
        '',
        ...profile.highlights.map((item) => `  • ${escapeHtml(item)}`),
      ].join('\n'),
    );
  }

  private cmdProjects(): void {
    const rows: string[] = [span('ps-heading', 'Key Projects'), ''];
    for (const p of projects) {
      rows.push(`${span('ps-accent', p.name)} (${escapeHtml(p.year)}) — ${escapeHtml(p.tagline)}`);
      rows.push(`  Tech: ${escapeHtml(p.tech.join(', '))}`);
      if (p.github) rows.push(`  GitHub: ${urlLink(p.github)}`);
      rows.push('');
    }
    this.io.html(rows.join('\n'));
  }

  private cmdSkills(): void {
    const rows: string[] = [span('ps-heading', 'Technical Skills'), ''];
    for (const [group, items] of Object.entries(skills)) {
      rows.push(`${span('ps-accent', group)}: ${escapeHtml(items.join(', '))}`);
    }
    this.io.html(rows.join('\n'));
  }

  private cmdExperience(): void {
    const rows: string[] = [span('ps-heading', 'Experience'), ''];
    for (const e of experience) {
      rows.push(`${span('ps-accent', e.role)} — ${escapeHtml(e.company)} (${escapeHtml(e.period)})`);
      for (const pt of e.points) rows.push(`  • ${escapeHtml(pt)}`);
      rows.push('');
    }
    rows.push(span('ps-heading', 'Education'), '');
    for (const ed of education) {
      rows.push(`${span('ps-accent', ed.degree)} — ${escapeHtml(ed.school)} (${escapeHtml(ed.period)})`);
      for (const pt of ed.points ?? []) rows.push(`  • ${escapeHtml(pt)}`);
    }
    this.io.html(rows.join('\n'));
  }

  private cmdContact(): void {
    const rows = [span('ps-heading', 'Contact & Links'), ''];
    for (const s of socials) rows.push(`  ${escapeHtml(s.label.padEnd(10))} ${urlLink(s.url, s.handle)}`);
    this.io.html(rows.join('\n'));
  }
}

export class WinTerminalView implements WinShellIO {
  readonly el: HTMLElement;
  readonly shell: WinShell;
  private readonly screen: HTMLElement;
  private readonly output: HTMLElement;
  private readonly inputRow: HTMLElement;
  private readonly promptEl: HTMLElement;
  private readonly input: HTMLInputElement;
  private historyIdx = -1;
  private draft = '';
  private destroyed = false;

  constructor(fs: VFS, host: WinShellHost) {
    this.output = h('div', { class: 'ps-output', role: 'log', 'aria-live': 'polite' });
    this.promptEl = h('span', { class: 'ps-prompt' });
    this.input = h('input', {
      class: 'ps-input',
      type: 'text',
      autocomplete: 'off',
      autocapitalize: 'off',
      autocorrect: 'off',
      spellcheck: 'false',
      maxlength: 200,
      'aria-label': 'PowerShell input',
    });
    this.inputRow = h('div', { class: 'ps-input-row' }, this.promptEl, this.input);
    this.screen = h('div', { class: 'ps-screen scroll' }, this.output, this.inputRow);

    const chips = ['help', 'systeminfo', 'dir', 'about', 'projects', 'skills', 'restart'];
    const chipBar = h(
      'div',
      { class: 'ps-chips', 'aria-label': 'Quick PowerShell commands' },
      chips.map((c) => h('button', { class: 'ps-chip', type: 'button', onclick: () => void this.typeAndRun(c) }, c)),
    );

    const tabStrip = h(
      'div',
      { class: 'wt-tabs' },
      h('div', { class: 'wt-tab active' }, 'Windows PowerShell'),
      h(
        'button',
        {
          class: 'wt-tab-add',
          type: 'button',
          title: 'Clear terminal',
          'aria-label': 'Clear terminal',
          onclick: () => {
            this.clear();
            this.printHeader();
            this.focus();
          },
        },
        '+',
      ),
    );

    this.el = h('div', { class: 'app win11-terminal' }, tabStrip, this.screen, chipBar);
    this.shell = new WinShell(fs, this, host);
    this.printHeader();
    this.updatePrompt();
    this.bind();
  }

  private printHeader(): void {
    this.print('Windows PowerShell');
    this.print(`Copyright (C) Microsoft Corporation / ${winOs.name} Portfolio. All rights reserved.`);
    this.print('');
    this.html(`Type ${cmdLink('help')} to inspect commands, ${cmdLink('dir')} to browse files, or ${cmdLink('restart')} to return to BIOS.`);
    this.print('');
  }

  print(text: string, cls = ''): HTMLElement {
    const line = h('div', { class: `ps-line ${cls}`.trim() }, text);
    this.output.append(line);
    this.scroll();
    return line;
  }

  html(markup: string): void {
    this.output.append(h('div', { class: 'ps-line', html: markup }));
    this.scroll();
  }

  clear(): void {
    this.output.replaceChildren();
  }

  focus(): void {
    this.input.focus({ preventScroll: true });
  }

  destroy(): void {
    this.destroyed = true;
  }

  private updatePrompt(): void {
    this.promptEl.textContent = this.shell.prompt;
  }

  private echo(cmd: string): void {
    this.output.append(h('div', { class: 'ps-line ps-echo' }, `${this.shell.prompt}${cmd}`));
  }

  private scroll(): void {
    this.screen.scrollTop = this.screen.scrollHeight;
  }

  run(command: string): void {
    if (this.destroyed) return;
    this.echo(command);
    this.input.value = '';
    this.historyIdx = -1;
    this.shell.execute(command);
    if (this.destroyed) return;
    this.updatePrompt();
    this.scroll();
    this.focus();
  }

  async typeAndRun(command: string): Promise<void> {
    this.input.value = '';
    for (const ch of command) {
      if (this.destroyed) return;
      this.input.value += ch;
      await sleep(18);
    }
    this.run(command);
  }

  private bind(): void {
    this.input.addEventListener('keydown', (e) => {
      const hist = this.shell.history;
      if (e.key === 'Enter') {
        e.preventDefault();
        this.run(this.input.value);
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (!hist.length) return;
        if (this.historyIdx === -1) {
          this.draft = this.input.value;
          this.historyIdx = hist.length - 1;
        } else this.historyIdx = Math.max(0, this.historyIdx - 1);
        this.input.value = hist[this.historyIdx];
      } else if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (this.historyIdx === -1) return;
        this.historyIdx++;
        if (this.historyIdx >= hist.length) {
          this.historyIdx = -1;
          this.input.value = this.draft;
        } else this.input.value = hist[this.historyIdx];
      } else if (e.key === 'Tab') {
        e.preventDefault();
        const res = this.shell.complete(this.input.value);
        if (res.options.length > 1) {
          this.echo(this.input.value);
          this.print(res.options.join('    '), 'ps-dim');
        }
        this.input.value = res.value;
      } else if (e.ctrlKey && e.key.toLowerCase() === 'l') {
        e.preventDefault();
        this.clear();
      }
    });

    this.screen.addEventListener('mouseup', () => {
      if (!window.getSelection()?.toString()) this.focus();
    });

    this.output.addEventListener('click', (e) => {
      if (!(e.target instanceof Element)) return;
      const target = e.target.closest<HTMLElement>('[data-cmd]');
      if (!target) return;
      e.preventDefault();
      this.run(target.dataset.cmd!);
    });
  }
}
