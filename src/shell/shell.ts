import { profile } from '../content/profile';
import { HOME, VFS, displayPath, resolvePath, type FsNode } from '../fs/vfs';
import { commonPrefix } from '../utils/text';
import { commands } from './commands';
import { ParseError, parse, type Segment } from './parser';

export const MAX_INPUT_LENGTH = 2048;
export const MAX_CHAIN_SEGMENTS = 16;
export const MAX_HISTORY = 200;

export function seedBinaries(fs: VFS): void {
  if (!fs.isFrozen) {
    for (const cmd of commands) {
      if (!cmd.hidden) fs.writeFile(`/bin/${cmd.name}`, `ELF binary: ${cmd.summary}`);
    }
    fs.freeze();
  }
}

export interface ShellIO {
  print(text: string, cls?: string): void;
  html(markup: string): void;
  clear(): void;
}

export interface ShellHost {
  readonly inGUI: boolean;
  startGUI(): void;
  logout(): void;
  reboot(): void;
  shutdown(): void;
  openFile(path: string, node: FsNode): boolean;
  openApp(id: string): boolean;
}

export interface CommandContext {
  shell: Shell;
  io: ShellIO;
  host: ShellHost;
  fs: VFS;
}

export type Category = 'Portfolio' | 'Files' | 'System' | 'Session' | 'Fun';

export interface Command {
  name: string;
  summary: string;
  usage?: string;
  category: Category;
  aliases?: string[];
  hidden?: boolean;
  run(args: string[], ctx: CommandContext): number | void | Promise<number | void>;
}

export class Shell {
  cwd = HOME;
  readonly history: string[] = [];
  lastExit = 0;
  private readonly registry = new Map<string, Command>();

  constructor(
    readonly fs: VFS,
    readonly io: ShellIO,
    readonly host: ShellHost,
  ) {
    for (const cmd of commands) {
      this.registry.set(cmd.name, cmd);
      for (const alias of cmd.aliases ?? []) this.registry.set(alias, cmd);
    }
    seedBinaries(fs);
  }

  get user(): string {
    return profile.username;
  }

  get hostname(): string {
    return profile.hostname;
  }

  get promptPath(): string {
    return displayPath(this.cwd);
  }

  get commandList(): Command[] {
    return commands.filter((c) => !c.hidden);
  }

  find(name: string): Command | undefined {
    return this.registry.get(name);
  }

  async execute(input: string): Promise<number> {
    if (input.length > MAX_INPUT_LENGTH) {
      this.io.print('pelsh: command line too long', 't-error');
      this.lastExit = 1;
      return 1;
    }
    const line = input.trim();
    if (!line) return this.lastExit;
    if (this.history[this.history.length - 1] !== line) {
      this.history.push(line);
      if (this.history.length > MAX_HISTORY) this.history.shift();
    }

    let segments: Segment[];
    try {
      segments = parse(line);
    } catch (err) {
      if (err instanceof ParseError) {
        this.io.print(`pelsh: ${err.message}`, 't-error');
        this.lastExit = 1;
        return 1;
      }
      throw err;
    }
    if (segments.length > MAX_CHAIN_SEGMENTS) {
      this.io.print(`pelsh: too many chained commands (max ${MAX_CHAIN_SEGMENTS})`, 't-error');
      this.lastExit = 1;
      return 1;
    }

    for (const { argv, op } of segments) {
      if (op === '&&' && this.lastExit !== 0) continue;
      this.lastExit = await this.runOne(argv);
    }
    return this.lastExit;
  }

  private async runOne([name, ...args]: string[]): Promise<number> {
    const cmd = this.registry.get(name);
    if (!cmd) {
      this.io.print(`${name}: command not found. Type 'help' to see available commands.`, 't-error');
      return 127;
    }
    if (args.includes('--help')) {
      this.io.print(`${cmd.usage ?? cmd.name} - ${cmd.summary}`);
      return 0;
    }
    try {
      const code = await cmd.run(args, { shell: this, io: this.io, host: this.host, fs: this.fs });
      return typeof code === 'number' ? code : 0;
    } catch (err) {
      this.io.print(`${name}: ${err instanceof Error ? err.message : String(err)}`, 't-error');
      return 1;
    }
  }

  complete(input: string): { value: string; options: string[] } {
    const lastSpace = input.lastIndexOf(' ');
    const head = input.slice(0, lastSpace + 1);
    const word = input.slice(lastSpace + 1);

    if (lastSpace === -1 || /(&&|;)\s*$/.test(head)) {
      const names = [...new Set(this.commandList.map((c) => c.name))].filter((n) => n.startsWith(word)).sort();
      return this.applyCompletion(head, word, names, (n) => n);
    }

    const slash = word.lastIndexOf('/');
    const dirPart = slash >= 0 ? word.slice(0, slash + 1) : '';
    const partial = word.slice(slash + 1);
    const dirPath = resolvePath(this.cwd, dirPart || '.');
    const showHidden = partial.startsWith('.');
    const entries = this.fs
      .list(dirPath, showHidden)
      .filter((n) => n.name.startsWith(partial))
      .map((n) => n.name + (n.type === 'dir' ? '/' : ''));
    return this.applyCompletion(head + dirPart, partial, entries, (n) => n);
  }

  private applyCompletion(
    head: string,
    partial: string,
    options: string[],
    label: (s: string) => string,
  ): { value: string; options: string[] } {
    if (!options.length) return { value: head + partial, options: [] };
    if (options.length === 1) {
      const only = options[0];
      return { value: head + only + (only.endsWith('/') ? '' : ' '), options: [] };
    }
    const prefix = commonPrefix(options);
    return { value: head + (prefix.length > partial.length ? prefix : partial), options: options.map(label) };
  }

  lookup(cmd: string, path: string): { path: string; node: FsNode } | null {
    const abs = resolvePath(this.cwd, path);
    const node = this.fs.get(abs);
    if (!node) {
      this.io.print(`${cmd}: ${path}: No such file or directory`, 't-error');
      return null;
    }
    return { path: abs, node };
  }
}

