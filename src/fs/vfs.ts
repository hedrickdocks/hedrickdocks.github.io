import { education, experience, os, profile, projects, skills, socials } from '../content/profile';

export type FileKind = 'text' | 'markdown' | 'pdf';

export interface FileNode {
  type: 'file';
  name: string;
  kind: FileKind;
  content: string;
  url?: string;
  hidden?: boolean;
}

export interface DirNode {
  type: 'dir';
  name: string;
  children: Map<string, FsNode>;
  hidden?: boolean;
}

export type FsNode = FileNode | DirNode;

export const HOME = `/home/${profile.username}`;

export function resolvePath(cwd: string, path: string): string {
  let p = path.trim();
  if (p === '' ) return cwd;
  if (p === '~' || p.startsWith('~/')) p = HOME + p.slice(1);
  const absolute = p.startsWith('/') ? p : `${cwd}/${p}`;
  const parts: string[] = [];
  for (const seg of absolute.split('/')) {
    if (seg === '' || seg === '.') continue;
    if (seg === '..') parts.pop();
    else parts.push(seg);
  }
  return '/' + parts.join('/');
}

export function displayPath(path: string): string {
  if (path === HOME) return '~';
  if (path.startsWith(HOME + '/')) return '~' + path.slice(HOME.length);
  return path;
}

export function basename(path: string): string {
  const i = path.lastIndexOf('/');
  return path.slice(i + 1) || '/';
}

export function dirname(path: string): string {
  const i = path.lastIndexOf('/');
  return i <= 0 ? '/' : path.slice(0, i);
}

export class VFS {
  readonly root: DirNode = { type: 'dir', name: '/', children: new Map() };
  private frozen = false;

  get isFrozen(): boolean {
    return this.frozen;
  }

  get(path: string): FsNode | null {
    if (path === '/') return this.root;
    let node: FsNode = this.root;
    for (const seg of path.split('/').filter(Boolean)) {
      if (node.type !== 'dir') return null;
      const next = node.children.get(seg);
      if (!next) return null;
      node = next;
    }
    return node;
  }

  isDir(path: string): boolean {
    return this.get(path)?.type === 'dir';
  }

  list(path: string, includeHidden = false): FsNode[] {
    const node = this.get(path);
    if (!node || node.type !== 'dir') return [];
    return [...node.children.values()]
      .filter((n) => includeHidden || !n.name.startsWith('.'))
      .sort((a, b) => (a.type === b.type ? a.name.localeCompare(b.name) : a.type === 'dir' ? -1 : 1));
  }

  mkdir(path: string): DirNode {
    if (this.frozen) throw new Error('EROFS: Read-only file system');
    let node = this.root;
    for (const seg of path.split('/').filter(Boolean)) {
      let next = node.children.get(seg);
      if (!next) {
        next = { type: 'dir', name: seg, children: new Map() };
        node.children.set(seg, next);
      }
      if (next.type !== 'dir') throw new Error(`${path}: Not a directory`);
      node = next;
    }
    return node;
  }

  writeFile(path: string, content: string, kind: FileKind = 'text', url?: string): FileNode {
    if (this.frozen) throw new Error('EROFS: Read-only file system');
    const dir = this.mkdir(dirname(path));
    const name = basename(path);
    const file: FileNode = { type: 'file', name, kind, content, url };
    dir.children.set(name, file);
    return file;
  }

  freeze(): this {
    this.frozen = true;
    const lockMap = (map: Map<string, FsNode>) => {
      const deny = () => {
        throw new Error('EROFS: Read-only file system');
      };
      Object.defineProperties(map, {
        set: { value: deny, configurable: false },
        delete: { value: deny, configurable: false },
        clear: { value: deny, configurable: false },
      });
      Object.freeze(map);
    };
    const walk = (node: FsNode) => {
      if (node.type === 'dir') {
        for (const child of node.children.values()) walk(child);
        lockMap(node.children);
      }
      Object.freeze(node);
    };
    walk(this.root);
    return this;
  }
}

const line = (n = 48) => '─'.repeat(n);

function aboutText(): string {
  return [
    `${profile.fullName}`,
    `${profile.title} · ${profile.location}`,
    line(),
    profile.summary,
    '',
    'Highlights:',
    ...profile.highlights.map((h) => `  • ${h}`),
    '',
    `Interests: ${profile.interests.join(', ')}`,
  ].join('\n');
}

function skillsText(): string {
  const width = Math.max(...Object.keys(skills).map((k) => k.length));
  return Object.entries(skills)
    .map(([group, items]) => `${group.padEnd(width)}  ${items.join(', ')}`)
    .join('\n');
}

function experienceText(): string {
  const exp = experience.flatMap((e) => [
    `${e.role} @ ${e.company}`,
    `  ${e.period}`,
    ...e.points.map((p) => `  • ${p}`),
    '',
  ]);
  const edu = education.flatMap((e) => [
    `${e.degree}`,
    `  ${e.school} · ${e.period}`,
    ...(e.points ?? []).map((p) => `  • ${p}`),
  ]);
  return ['EXPERIENCE', line(), ...exp, 'EDUCATION', line(), ...edu].join('\n');
}

function contactText(): string {
  const width = Math.max(...socials.map((s) => s.label.length));
  return socials.map((s) => `${s.label.padEnd(width)}  ${s.handle}  ->  ${s.url}`).join('\n');
}

export function projectMarkdown(p: (typeof projects)[number]): string {
  return [
    `# ${p.name}`,
    '',
    `_${p.tagline}_`,
    '',
    p.description,
    '',
    `**Tech:** ${p.tech.join(', ')}`,
    `**Year:** ${p.year}`,
    '',
    ...(p.github ? [`- Source: [${p.github}](${p.github})`] : []),
    ...(p.demo ? [`- Live demo: [${p.demo}](${p.demo})`] : []),
  ].join('\n');
}

export function buildFileSystem(): VFS {
  const fs = new VFS();
  fs.mkdir('/bin');
  fs.mkdir('/tmp');
  fs.mkdir(`${HOME}/Desktop`);
  fs.mkdir(`${HOME}/Downloads`);

  fs.writeFile(`${HOME}/about.txt`, aboutText());
  fs.writeFile(`${HOME}/skills.txt`, skillsText());
  fs.writeFile(`${HOME}/experience.txt`, experienceText());
  fs.writeFile(`${HOME}/contact.txt`, contactText());
  fs.writeFile(`${HOME}/Documents/resume.pdf`, '', 'pdf', os.resumeUrl);
  fs.writeFile(
    `${HOME}/Documents/README.md`,
    `# Welcome to ${os.name}\n\nThis is ${profile.name}'s portfolio. Open **Projects** to see my work, or **resume.pdf** for my CV.\n`,
    'markdown',
  );
  for (const p of projects) fs.writeFile(`${HOME}/Projects/${p.slug}.md`, projectMarkdown(p), 'markdown');

  fs.writeFile(
    `${HOME}/.secret`,
    'You found the secret file! 🥚\nThere is no cow level... or is there? Try `cowsay`.',
  );
  fs.writeFile('/etc/hostname', profile.hostname);
  fs.writeFile(
    '/etc/os-release',
    [
      `NAME="${os.name}"`,
      `VERSION="${os.version} (${os.codename})"`,
      `ID=pelos`,
      `ID_LIKE=ubuntu debian`,
      `PRETTY_NAME="${os.name} ${os.version}"`,
      `HOME_URL="https://hedrickdocks.github.io/"`,
    ].join('\n'),
  );
  fs.writeFile('/etc/motd', `Welcome to ${os.name} ${os.version}! Type 'help' to get started.`);
  return fs;
}
