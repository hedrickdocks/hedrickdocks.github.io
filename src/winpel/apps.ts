import { education, experience, os, profile, projects, skills, socials, winOs } from '../content/profile';
import type { AppDefinition } from '../desktop/windowManager';
import { HOME, basename, dirname, type FsNode } from '../fs/vfs';
import { h } from '../utils/dom';
import { renderMarkdown } from '../utils/text';
import { browserApp } from './browser';
import { winIcons } from './icons';
import { WIN_HOME, WinTerminalView, vfsToWinPath, type WinDrive } from './powershell';
import { DEFAULT_WIFI_NETWORK, WIN11_ACCENTS, WIN11_WALLPAPERS, winPelSettings, type WinPelSettings } from './settings';

type ExplorerMode = { kind: 'this-pc' } | { kind: 'recycle-bin' } | { kind: 'vfs'; drive: WinDrive; path: string };

const extLink = (url: string, label: string, cls = 'w11-btn') =>
  h('a', { class: cls, href: url, target: '_blank', rel: 'noopener noreferrer' }, label);

function nodeIcon(node: FsNode): string {
  if (node.type === 'dir') return winIcons.folder;
  if (node.kind === 'pdf') return winIcons.pdf;
  if (node.kind === 'markdown') return winIcons.markdownFile;
  return winIcons.textFile;
}

function parseExplorerArg(arg?: string): ExplorerMode {
  if (!arg || arg === 'this-pc') return { kind: 'this-pc' };
  if (arg === 'recycle-bin') return { kind: 'recycle-bin' };
  if (arg.startsWith('D:')) {
    const rel = arg.slice(2).replace(/\\/g, '/');
    return { kind: 'vfs', drive: 'D', path: rel.startsWith('/') ? rel : `/${rel}` };
  }
  if (arg.startsWith('/')) {
    if (arg === HOME || arg.startsWith(HOME + '/')) return { kind: 'vfs', drive: 'C', path: arg };
    return { kind: 'vfs', drive: 'D', path: arg };
  }
  return { kind: 'vfs', drive: 'C', path: HOME };
}

const explorerApp: AppDefinition = {
  id: 'explorer',
  name: 'File Explorer',
  icon: winIcons.explorer,
  width: 880,
  height: 560,
  create(ctx, arg) {
    let mode: ExplorerMode = parseExplorerArg(arg);
    const back: ExplorerMode[] = [];
    const fwd: ExplorerMode[] = [];
    let filterText = '';

    const backBtn = h('button', { class: 'w11-icon-btn', type: 'button', 'aria-label': 'Back', html: winIcons.back, onclick: () => { const prev = back.pop(); if (prev) navigate(prev, 'back'); } });
    const fwdBtn = h('button', { class: 'w11-icon-btn', type: 'button', 'aria-label': 'Forward', html: winIcons.forward, onclick: () => { const next = fwd.pop(); if (next) navigate(next, 'fwd'); } });
    const upBtn = h('button', {
      class: 'w11-icon-btn',
      type: 'button',
      'aria-label': 'Up one level',
      html: winIcons.up,
      onclick: () => {
        if (mode.kind !== 'vfs') return;
        if (mode.drive === 'C' && mode.path === HOME) navigate({ kind: 'this-pc' });
        else if (mode.drive === 'D' && mode.path === '/') navigate({ kind: 'this-pc' });
        else navigate({ kind: 'vfs', drive: mode.drive, path: dirname(mode.path) });
      },
    });
    const refreshBtn = h('button', { class: 'w11-icon-btn', type: 'button', 'aria-label': 'Refresh', html: winIcons.refresh, onclick: () => render() });
    const addressEl = h('div', { class: 'fe-address' });
    const searchInput = h('input', { class: 'fe-search', type: 'search', placeholder: 'Search folder…', 'aria-label': 'Search current folder' });
    searchInput.addEventListener('input', () => {
      filterText = searchInput.value.trim().toLowerCase();
      renderContent();
    });

    const content = h('div', { class: 'fe-content scroll' });
    const status = h('div', { class: 'fe-status' });

    const navItems: { id: string; label: string; icon: string; target: ExplorerMode }[] = [
      { id: 'this-pc', label: 'This PC', icon: winIcons.thisPc, target: { kind: 'this-pc' } },
      { id: 'desktop', label: 'Desktop', icon: winIcons.desktopFolder, target: { kind: 'vfs', drive: 'C', path: `${HOME}/Desktop` } },
      { id: 'documents', label: 'Documents', icon: winIcons.documentsFolder, target: { kind: 'vfs', drive: 'C', path: `${HOME}/Documents` } },
      { id: 'downloads', label: 'Downloads', icon: winIcons.downloadsFolder, target: { kind: 'vfs', drive: 'C', path: `${HOME}/Downloads` } },
      { id: 'projects', label: 'Projects', icon: winIcons.folder, target: { kind: 'vfs', drive: 'C', path: `${HOME}/Projects` } },
      { id: 'drive-c', label: 'WinPel (C:)', icon: winIcons.driveC, target: { kind: 'vfs', drive: 'C', path: HOME } },
      { id: 'drive-d', label: 'PelOS Linux (D:)', icon: winIcons.driveD, target: { kind: 'vfs', drive: 'D', path: '/' } },
      { id: 'recycle-bin', label: 'Recycle Bin', icon: winIcons.recycleBin, target: { kind: 'recycle-bin' } },
    ];

    const nav = h(
      'aside',
      { class: 'fe-sidebar' },
      navItems.map((item) =>
        h(
          'button',
          { class: 'fe-nav-item', type: 'button', 'data-nav-id': item.id, onclick: () => navigate(item.target) },
          h('span', { class: 'fe-nav-icon', html: item.icon }),
          item.label,
        ),
      ),
    );

    const isSame = (a: ExplorerMode, b: ExplorerMode) =>
      a.kind === b.kind && (a.kind !== 'vfs' || (b.kind === 'vfs' && a.drive === b.drive && a.path === b.path));

    function navigate(next: ExplorerMode, via?: 'back' | 'fwd') {
      if (!isSame(mode, next)) {
        if (via === 'back') fwd.push(mode);
        else {
          back.push(mode);
          if (via !== 'fwd') fwd.length = 0;
        }
      }
      mode = next;
      filterText = '';
      searchInput.value = '';
      render();
    }

    function renderAddress() {
      const crumbs: HTMLElement[] = [
        h('button', { class: 'fe-crumb', type: 'button', onclick: () => navigate({ kind: 'this-pc' }) }, 'This PC'),
      ];
      if (mode.kind === 'recycle-bin') {
        crumbs.push(h('span', { class: 'fe-crumb-sep', html: winIcons.chevronRight }));
        crumbs.push(h('span', { class: 'fe-crumb current' }, 'Recycle Bin'));
      } else if (mode.kind === 'vfs') {
        const winPath = vfsToWinPath(mode.path, mode.drive);
        const parts = winPath.split('\\').filter(Boolean);
        crumbs.push(h('span', { class: 'fe-crumb-sep', html: winIcons.chevronRight }));
        crumbs.push(h('span', { class: 'fe-crumb current', title: winPath }, parts.join(' › ')));
      }
      addressEl.replaceChildren(...crumbs);
    }

    function renderContent() {
      if (mode.kind === 'recycle-bin') {
        content.replaceChildren(
          h('div', { class: 'fe-empty' }, h('div', { class: 'fe-empty-icon', html: winIcons.recycleBin }), h('p', {}, 'Recycle Bin is empty.')),
        );
        status.textContent = '0 items';
        return;
      }

      if (mode.kind === 'this-pc') {
        const folders: [string, string, ExplorerMode][] = [
          ['Desktop', winIcons.desktopFolder, { kind: 'vfs', drive: 'C', path: `${HOME}/Desktop` }],
          ['Documents', winIcons.documentsFolder, { kind: 'vfs', drive: 'C', path: `${HOME}/Documents` }],
          ['Downloads', winIcons.downloadsFolder, { kind: 'vfs', drive: 'C', path: `${HOME}/Downloads` }],
          ['Projects', winIcons.folder, { kind: 'vfs', drive: 'C', path: `${HOME}/Projects` }],
        ];
        const driveCard = (name: string, sub: string, icon: string, pct: number, barCls: string, target: ExplorerMode) =>
          h(
            'button',
            { class: 'fe-drive-card', type: 'button', onclick: () => navigate(target) },
            h('span', { class: 'fe-drive-icon', html: icon }),
            h(
              'div',
              { class: 'fe-drive-meta' },
              h('strong', {}, name),
              h('div', { class: 'fe-drive-bar' }, h('span', { class: `fe-drive-fill ${barCls}`, style: { width: `${pct}%` } })),
              h('small', { class: 'w11-muted' }, sub),
            ),
          );

        content.replaceChildren(
          h('h3', { class: 'fe-section-title' }, 'Quick folders'),
          h(
            'div',
            { class: 'fe-grid' },
            folders.map(([label, ico, target]) =>
              h(
                'button',
                { class: 'fe-item', type: 'button', ondblclick: () => navigate(target), onclick: () => navigate(target) },
                h('span', { class: 'fe-item-icon', html: ico }),
                h('span', { class: 'fe-item-name' }, label),
              ),
            ),
          ),
          h('h3', { class: 'fe-section-title' }, 'Devices and drives'),
          h(
            'div',
            { class: 'fe-drives' },
            driveCard('WinPel (C:)', '184 GB free of 300 GB · NTFS', winIcons.driveC, 39, '', { kind: 'vfs', drive: 'C', path: HOME }),
            driveCard('PelOS Linux (D:)', '3.1 TB free of 4.0 TB · EXT4 (Read-only)', winIcons.driveD, 23, 'linux', { kind: 'vfs', drive: 'D', path: '/' }),
          ),
        );
        status.textContent = '6 items · 2 drives online';
        return;
      }

      const items = ctx.fs.list(mode.path).filter((n) => !filterText || n.name.toLowerCase().includes(filterText));
      const drive = mode.drive;
      const base = mode.path;
      const grid = h(
        'div',
        { class: 'fe-grid' },
        items.map((node) => {
          const full = base === '/' ? `/${node.name}` : `${base}/${node.name}`;
          const open = () => {
            if (node.type === 'dir') navigate({ kind: 'vfs', drive, path: full });
            else ctx.wm.openFile(full, node);
          };
          const btn = h(
            'button',
            { class: 'fe-item', type: 'button', title: vfsToWinPath(full, drive) },
            h('span', { class: 'fe-item-icon', html: nodeIcon(node) }),
            h('span', { class: 'fe-item-name' }, node.name),
          );
          btn.addEventListener('click', () => {
            grid.querySelectorAll('.selected').forEach((n) => n.classList.remove('selected'));
            btn.classList.add('selected');
            if (matchMedia('(pointer: coarse)').matches) open();
          });
          btn.addEventListener('dblclick', open);
          btn.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), open()));
          return btn;
        }),
      );
      if (!items.length) grid.append(h('div', { class: 'fe-empty' }, h('p', { class: 'w11-muted' }, 'This folder is empty.')));
      content.replaceChildren(grid);
      status.textContent = `${items.length} item${items.length === 1 ? '' : 's'}`;
    }

    function render() {
      backBtn.toggleAttribute('disabled', !back.length);
      fwdBtn.toggleAttribute('disabled', !fwd.length);
      upBtn.toggleAttribute('disabled', mode.kind !== 'vfs');

      if (mode.kind === 'this-pc') ctx.setTitle('This PC — File Explorer');
      else if (mode.kind === 'recycle-bin') ctx.setTitle('Recycle Bin — File Explorer');
      else ctx.setTitle(`${mode.drive === 'D' && mode.path === '/' ? 'PelOS Linux (D:)' : mode.path === HOME ? 'Hedrick (C:)' : basename(mode.path)} — File Explorer`);

      for (const el of nav.querySelectorAll<HTMLElement>('[data-nav-id]')) {
        const id = el.dataset.navId!;
        const active =
          (id === 'this-pc' && mode.kind === 'this-pc') ||
          (id === 'recycle-bin' && mode.kind === 'recycle-bin') ||
          (mode.kind === 'vfs' &&
            ((id === 'drive-c' && mode.drive === 'C' && mode.path === HOME) ||
              (id === 'drive-d' && mode.drive === 'D' && mode.path === '/') ||
              (id === 'desktop' && mode.path === `${HOME}/Desktop`) ||
              (id === 'documents' && mode.path === `${HOME}/Documents`) ||
              (id === 'downloads' && mode.path === `${HOME}/Downloads`) ||
              (id === 'projects' && mode.path === `${HOME}/Projects`)));
        el.classList.toggle('active', active);
      }

      renderAddress();
      renderContent();
    }

    const el = h(
      'div',
      { class: 'app win11-explorer' },
      h('div', { class: 'fe-toolbar' }, backBtn, fwdBtn, upBtn, refreshBtn, addressEl, searchInput),
      h('div', { class: 'fe-body' }, nav, content),
      status,
    );
    render();
    return {
      el,
      reopen: (nextArg) => navigate(parseExplorerArg(nextArg)),
    };
  },
};

const terminalApp: AppDefinition = {
  id: 'terminal',
  name: 'Terminal',
  icon: winIcons.terminal,
  width: 780,
  height: 480,
  multi: true,
  create(ctx) {
    const view = new WinTerminalView(ctx.fs, {
      openApp: (id, arg) => !!ctx.wm.open(id, arg),
      openFile: (path, node) => ctx.wm.openFile(path, node),
      reboot: () => ctx.session.reboot(),
      shutdown: () => ctx.session.shutdown(),
      close: () => ctx.close(),
    });
    return {
      el: view.el,
      title: `Windows PowerShell — ${WIN_HOME}`,
      onFocus: () => setTimeout(() => view.focus(), 0),
      onClose: () => view.destroy(),
    };
  },
};

const resumeApp: AppDefinition = {
  id: 'resume',
  name: 'Microsoft Edge',
  icon: winIcons.edge,
  width: 820,
  height: 640,
  create() {
    const frame = h('iframe', {
      class: 'win11-pdf-frame',
      src: os.resumeUrl,
      title: 'resume.pdf',
      loading: 'lazy',
    });
    const el = h(
      'div',
      { class: 'app win11-edge' },
      h(
        'div',
        { class: 'edge-tabs' },
        h('div', { class: 'edge-tab active' }, h('span', { class: 'edge-tab-icon', html: winIcons.pdf }), 'resume.pdf — John Hedrick Molina'),
      ),
      h(
        'div',
        { class: 'edge-toolbar' },
        h('div', { class: 'edge-url' }, `file:///C:/Users/Hedrick/Documents/resume.pdf`),
        h('a', { class: 'w11-btn', href: os.resumeUrl, download: 'resume.pdf' }, h('span', { class: 'w11-btn-ico', html: winIcons.download }), 'Download PDF'),
        h('a', { class: 'w11-btn primary', href: os.resumeUrl, target: '_blank', rel: 'noopener noreferrer' }, h('span', { class: 'w11-btn-ico', html: winIcons.external }), 'Open'),
      ),
      frame,
    );
    return { el, title: 'resume.pdf — Microsoft Edge' };
  },
};

const notepadApp: AppDefinition = {
  id: 'notepad',
  name: 'Notepad',
  icon: winIcons.notepad,
  width: 700,
  height: 520,
  multi: true,
  create(ctx, arg) {
    const path = arg ?? `${HOME}/Documents/README.md`;
    const node = ctx.fs.get(path);
    const isMd = node?.type === 'file' && node.kind === 'markdown';
    let rendered = isMd;

    const body = h('div', { class: 'np-body scroll' });
    const toggleBtn = isMd
      ? h(
        'button',
        {
          class: 'np-menu-btn np-mode-btn',
          type: 'button',
          onclick: () => {
            rendered = !rendered;
            renderBody();
          },
        },
        'Raw Markdown',
      )
      : null;

    const renderBody = () => {
      if (!node || node.type !== 'file') {
        body.replaceChildren(h('p', { class: 'w11-muted' }, `Cannot open ${path}`));
        return;
      }
      if (toggleBtn) toggleBtn.textContent = rendered ? 'View Raw' : 'Preview Markdown';
      if (isMd && rendered) {
        body.replaceChildren(h('div', { class: 'w11-markdown', html: renderMarkdown(node.content) }));
      } else {
        body.replaceChildren(h('pre', { class: 'np-plain' }, node.content));
      }
    };

    const el = h(
      'div',
      { class: 'app win11-notepad' },
      h(
        'div',
        { class: 'np-menubar' },
        h('span', { class: 'np-menu-label' }, 'File'),
        h('span', { class: 'np-menu-label' }, 'Edit'),
        h('span', { class: 'np-menu-label' }, 'View'),
        h('div', { class: 'w11-spacer' }),
        toggleBtn,
      ),
      body,
      h(
        'div',
        { class: 'np-statusbar' },
        h('span', {}, 'Ln 1, Col 1'),
        h('span', {}, '100%'),
        h('span', {}, 'Windows (CRLF)'),
        h('span', {}, 'UTF-8'),
      ),
    );
    renderBody();
    return { el, title: `${basename(path)} — Notepad` };
  },
};

const aboutApp: AppDefinition = {
  id: 'about',
  name: 'About Me',
  icon: winIcons.about,
  width: 720,
  height: 580,
  create(ctx) {
    const el = h(
      'div',
      { class: 'app win11-about scroll' },
      h(
        'div',
        { class: 'w11-hero-card' },
        h('div', { class: 'w11-avatar' }, profile.avatarInitials),
        h(
          'div',
          {},
          h('h1', {}, profile.fullName),
          h('p', { class: 'w11-accent-text' }, profile.title),
          h('p', { class: 'w11-muted' }, `${profile.location} · ${profile.email}`),
        ),
      ),
      h('div', { class: 'w11-card' }, h('h2', {}, 'Overview'), h('p', {}, profile.summary)),
      h(
        'div',
        { class: 'w11-card' },
        h('h2', {}, 'Highlights'),
        h('ul', { class: 'w11-list' }, profile.highlights.map((x) => h('li', {}, x))),
      ),
      h(
        'div',
        { class: 'w11-card' },
        h('h2', {}, 'Skills'),
        h(
          'div',
          { class: 'w11-skill-grid' },
          Object.entries(skills).map(([group, items]) =>
            h('div', {}, h('h3', {}, group), h('div', { class: 'w11-tags' }, items.map((s) => h('span', { class: 'w11-tag' }, s)))),
          ),
        ),
      ),
      h(
        'div',
        { class: 'w11-card' },
        h('h2', {}, 'Experience & Education'),
        experience.map((e) =>
          h(
            'div',
            { class: 'w11-timeline-item' },
            h('div', { class: 'w11-timeline-head' }, h('strong', {}, `${e.role} — ${e.company}`), h('span', { class: 'w11-muted' }, e.period)),
            h('ul', { class: 'w11-list' }, e.points.map((pt) => h('li', {}, pt))),
          ),
        ),
        education.map((ed) =>
          h(
            'div',
            { class: 'w11-timeline-item' },
            h('div', { class: 'w11-timeline-head' }, h('strong', {}, `${ed.degree} — ${ed.school}`), h('span', { class: 'w11-muted' }, ed.period)),
            h('ul', { class: 'w11-list' }, (ed.points ?? []).map((pt) => h('li', {}, pt))),
          ),
        ),
      ),
      h(
        'div',
        { class: 'w11-actions' },
        h('button', { class: 'w11-btn primary', type: 'button', onclick: () => ctx.wm.open('projects') }, 'View Projects'),
        h('button', { class: 'w11-btn', type: 'button', onclick: () => ctx.wm.open('resume') }, 'Open Resume PDF'),
        h('button', { class: 'w11-btn', type: 'button', onclick: () => ctx.wm.open('contact') }, 'Contact Me'),
      ),
    );
    return { el, title: 'About Me' };
  },
};

const projectsApp: AppDefinition = {
  id: 'projects',
  name: 'Projects',
  icon: winIcons.projects,
  width: 860,
  height: 580,
  create(ctx) {
    const el = h(
      'div',
      { class: 'app win11-projects scroll' },
      h('div', { class: 'w11-page-head' }, h('h1', {}, 'Key Projects'), h('p', { class: 'w11-muted' }, `${projects.length} featured systems and applications`)),
      h(
        'div',
        { class: 'w11-project-grid' },
        projects.map((p) =>
          h(
            'article',
            { class: 'w11-card w11-project-card' },
            h('div', { class: 'w11-proj-head' }, h('span', { class: 'w11-proj-badge' }, p.name.slice(0, 1)), h('div', {}, h('h2', {}, p.name), h('small', { class: 'w11-muted' }, p.year))),
            h('p', { class: 'w11-accent-text' }, p.tagline),
            h('p', { class: 'w11-proj-desc' }, p.description),
            h('div', { class: 'w11-tags' }, p.tech.map((t) => h('span', { class: 'w11-tag' }, t))),
            h(
              'div',
              { class: 'w11-actions' },
              p.github ? extLink(p.github, 'Source') : null,
              p.demo ? extLink(p.demo, 'Live Demo', 'w11-btn primary') : null,
              h('button', { class: 'w11-btn', type: 'button', onclick: () => ctx.wm.open('notepad', `${HOME}/Projects/${p.slug}.md`) }, 'Read spec in Notepad'),
            ),
          ),
        ),
      ),
    );
    return { el, title: 'Projects' };
  },
};

const contactApp: AppDefinition = {
  id: 'contact',
  name: 'Contact',
  icon: winIcons.contact,
  width: 640,
  height: 540,
  create() {
    const name = h('input', { name: 'name', required: true, placeholder: 'Your name', autocomplete: 'name' });
    const subject = h('input', { name: 'subject', required: true, placeholder: "Let's collaborate" });
    const message = h('textarea', { name: 'message', required: true, rows: 5, placeholder: 'Hi Hedrick, …' });
    const form = h(
      'form',
      { class: 'w11-card w11-form' },
      h('label', {}, 'Your name', name),
      h('label', {}, 'Subject', subject),
      h('label', {}, 'Message', message),
      h('button', { class: 'w11-btn primary', type: 'submit' }, 'Send email'),
      h('p', { class: 'w11-muted small' }, `Opens your mail client addressed to ${profile.email}.`),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const body = `${message.value}\n\n— ${name.value}`;
      window.location.href = `mailto:${profile.email}?subject=${encodeURIComponent(subject.value)}&body=${encodeURIComponent(body)}`;
    });

    const el = h(
      'div',
      { class: 'app win11-contact scroll' },
      h('div', { class: 'w11-page-head' }, h('h1', {}, 'Contact'), h('p', { class: 'w11-muted' }, 'Reach out for software development, embedded systems, or AI projects.')),
      h('div', { class: 'w11-social-row' }, socials.map((s) => extLink(s.url, `${s.label} · ${s.handle}`))),
      form,
    );
    return { el, title: 'Contact' };
  },
};

type WinSettingsPage = 'personalization' | 'taskbar' | 'network' | 'system' | 'about';

const settingsApp: AppDefinition = {
  id: 'settings',
  name: 'Settings',
  icon: winIcons.settings,
  width: 860,
  height: 600,
  create(ctx, arg) {
    type NetTool = null | 'diagnose' | 'speedtest';
    let page: WinSettingsPage = 'personalization';
    let netTool: NetTool = null;
    let diagState: { status: 'idle' | 'running' | 'ok' | 'issue'; steps: string[]; issue?: string } = {
      status: 'idle',
      steps: [],
    };
    let speedState: { status: 'idle' | 'running' | 'done' | 'offline'; progress: number; down: number; up: number; ping: number } = {
      status: 'idle',
      progress: 0,
      down: 0,
      up: 0,
      ping: 0,
    };
    const timers: number[] = [];
    const clearTimers = () => {
      while (timers.length) window.clearTimeout(timers.pop());
    };

    const parseArg = (a?: string) => {
      if (a === 'taskbar' || a === 'system' || a === 'about' || a === 'network') {
        page = a;
        netTool = null;
      } else if (a === 'network:diagnose') {
        page = 'network';
        netTool = 'diagnose';
      } else if (a === 'network:speedtest') {
        page = 'network';
        netTool = 'speedtest';
      } else if (a === 'personalization') {
        page = 'personalization';
        netTool = null;
      }
    };
    parseArg(arg);

    const nav = h('aside', { class: 'ws-nav' });
    const body = h('div', { class: 'ws-content scroll' });
    const el = h('div', { class: 'app win11-settings' }, nav, body);

    const navDef: [WinSettingsPage, string][] = [
      ['personalization', 'Personalization'],
      ['taskbar', 'Taskbar'],
      ['network', 'Network & internet'],
      ['system', 'System'],
      ['about', 'About'],
    ];

    const runDiagnostics = () => {
      clearTimers();
      netTool = 'diagnose';
      const s = winPelSettings.get();
      diagState = { status: 'running', steps: ['Checking network adapter status...'] };
      render();

      timers.push(
        window.setTimeout(() => {
          if (s.airplaneMode) {
            diagState = {
              status: 'issue',
              steps: ['Checked network adapter status', 'Airplane mode is currently enabled'],
              issue: 'Turn off Airplane mode to restore Wi-Fi connectivity.',
            };
            render();
            return;
          }
          if (!s.wifi || !s.wifiNetwork) {
            diagState = {
              status: 'issue',
              steps: [
                'Checked network adapter status',
                !s.wifi ? 'Wi-Fi radio is turned off' : 'No Wi-Fi network is currently connected',
              ],
              issue: `Turn on Wi-Fi and connect to ${DEFAULT_WIFI_NETWORK}.`,
            };
            render();
            return;
          }
          const activeNet = s.wifiNetwork;
          diagState = {
            status: 'running',
            steps: ['Checked network adapter status', `Verified Wi-Fi association (${activeNet})...`],
          };
          render();
          timers.push(
            window.setTimeout(() => {
              diagState = {
                status: 'ok',
                steps: [
                  'Network adapter: Intel Wi-Fi 6E AX211 — Working properly',
                  `Wi-Fi connection: ${activeNet} (5 GHz, WPA3) — Connected`,
                  'DNS & default gateway: Reachable (14 ms)',
                ],
              };
              render();
            }, 520),
          );
        }, 420),
      );
    };

    const runSpeedTest = () => {
      clearTimers();
      netTool = 'speedtest';
      const s = winPelSettings.get();
      if (s.airplaneMode || !s.wifi || !s.wifiNetwork) {
        speedState = { status: 'offline', progress: 0, down: 0, up: 0, ping: 0 };
        render();
        return;
      }
      const targetDown = 312 + Math.round(Math.random() * 68);
      const targetUp = 184 + Math.round(Math.random() * 42);
      const targetPing = 11 + Math.round(Math.random() * 7);
      speedState = { status: 'running', progress: 15, down: Math.round(targetDown * 0.25), up: 0, ping: targetPing };
      render();

      const steps = [
        { delay: 280, progress: 42, down: Math.round(targetDown * 0.78), up: 0 },
        { delay: 560, progress: 68, down: targetDown, up: Math.round(targetUp * 0.45) },
        { delay: 880, progress: 90, down: targetDown, up: Math.round(targetUp * 0.86) },
        { delay: 1180, progress: 100, down: targetDown, up: targetUp, done: true },
      ];
      for (const st of steps) {
        timers.push(
          window.setTimeout(() => {
            speedState = {
              status: st.done ? 'done' : 'running',
              progress: st.progress,
              down: st.down,
              up: st.up,
              ping: targetPing,
            };
            render();
          }, st.delay),
        );
      }
    };

    const renderNav = () => {
      nav.replaceChildren(
        h(
          'div',
          { class: 'ws-profile' },
          h('div', { class: 'ws-avatar' }, profile.avatarInitials),
          h('div', {}, h('strong', {}, profile.fullName), h('small', { class: 'w11-muted' }, profile.email)),
        ),
        ...navDef.map(([id, label]) =>
          h(
            'button',
            {
              class: `ws-nav-item ${page === id ? 'active' : ''}`,
              type: 'button',
              onclick: () => {
                page = id;
                render();
              },
            },
            label,
          ),
        ),
      );
    };

    const renderPersonalization = (s: WinPelSettings) => {
      body.replaceChildren(
        h('h1', {}, 'Personalization'),
        h(
          'div',
          { class: 'w11-card' },
          h('h2', {}, 'Choose your mode'),
          h(
            'div',
            { class: 'ws-mode-row' },
            (['light', 'dark'] as const).map((t) =>
              h(
                'button',
                {
                  class: `ws-mode-card ${s.theme === t ? 'active' : ''}`,
                  type: 'button',
                  onclick: () => winPelSettings.setTheme(t),
                },
                h('span', { class: `ws-mode-preview ${t}` }),
                h('span', {}, t === 'light' ? 'Light' : 'Dark'),
              ),
            ),
          ),
        ),
        h(
          'div',
          { class: 'w11-card' },
          h('h2', {}, 'Background'),
          h(
            'div',
            { class: 'ws-wp-grid' },
            WIN11_WALLPAPERS.map((wp) =>
              h(
                'button',
                {
                  class: `ws-wp-card ${s.wallpaper === wp.id ? 'active' : ''}`,
                  type: 'button',
                  onclick: () => winPelSettings.update({ wallpaper: wp.id }),
                },
                h(
                  'span',
                  { class: 'ws-wp-thumb', style: { background: wp.preview } },
                  h('img', {
                    src: wp.thumbUrl,
                    alt: wp.name,
                    loading: 'lazy',
                    style: { width: '100%', height: '100%', objectFit: 'cover', borderRadius: '4px', display: 'block' },
                  }),
                ),
                h('span', {}, wp.name),
              ),
            ),
          ),
        ),
        h(
          'div',
          { class: 'w11-card' },
          h('h2', {}, 'Accent color'),
          h(
            'div',
            { class: 'ws-accent-row' },
            WIN11_ACCENTS.map((c) =>
              h('button', {
                class: `ws-accent-swatch ${s.accent === c.id ? 'active' : ''}`,
                type: 'button',
                title: c.label,
                'aria-label': c.label,
                style: { backgroundColor: s.theme === 'dark' ? c.dark : c.light },
                onclick: () => winPelSettings.update({ accent: c.id }),
              }),
            ),
          ),
        ),
      );
    };

    const renderTaskbar = (s: WinPelSettings) => {
      body.replaceChildren(
        h('h1', {}, 'Taskbar'),
        h(
          'div',
          { class: 'w11-card ws-setting-row' },
          h('div', {}, h('strong', {}, 'Taskbar alignment'), h('p', { class: 'w11-muted small' }, 'Position Start and pinned apps on the taskbar.')),
          h(
            'div',
            { class: 'w11-seg' },
            (['center', 'left'] as const).map((a) =>
              h('button', { class: `w11-seg-btn ${s.taskbarAlign === a ? 'active' : ''}`, type: 'button', onclick: () => winPelSettings.update({ taskbarAlign: a }) }, a === 'center' ? 'Center' : 'Left'),
            ),
          ),
        ),
        h(
          'div',
          { class: 'w11-card ws-setting-row' },
          h('div', {}, h('strong', {}, 'Desktop icon size'), h('p', { class: 'w11-muted small' }, 'Adjust spacing and icon scale on the desktop grid.')),
          h(
            'div',
            { class: 'w11-seg' },
            (['small', 'standard', 'large'] as const).map((sz) =>
              h('button', { class: `w11-seg-btn ${s.iconSize === sz ? 'active' : ''}`, type: 'button', onclick: () => winPelSettings.update({ iconSize: sz }) }, sz === 'small' ? 'Small' : sz === 'standard' ? 'Medium' : 'Large'),
            ),
          ),
        ),
      );
    };

    const renderSystem = (s: WinPelSettings) => {
      const brightPct = Math.round(((s.brightness - 35) / (100 - 35)) * 100);
      const bright = h('input', {
        class: 'w11-slider',
        type: 'range',
        min: '35',
        max: '100',
        value: String(s.brightness),
        style: { '--val': `${brightPct}%` } as unknown as Partial<CSSStyleDeclaration>,
        'aria-label': 'Brightness',
      });
      bright.addEventListener('input', () => {
        const v = Number(bright.value);
        bright.style.setProperty('--val', `${Math.round(((v - 35) / (100 - 35)) * 100)}%`);
        winPelSettings.update({ brightness: v });
      });

      body.replaceChildren(
        h('h1', {}, 'System'),
        h(
          'div',
          { class: 'w11-card ws-setting-row' },
          h('div', {}, h('strong', {}, 'Brightness'), h('p', { class: 'w11-muted small' }, `${s.brightness}% display level`)),
          bright,
        ),
        h(
          'div',
          { class: 'w11-card ws-setting-row' },
          h('div', {}, h('strong', {}, 'Night light'), h('p', { class: 'w11-muted small' }, 'Use warmer amber tones to reduce eye strain.')),
          h('button', { class: `w11-toggle ${s.nightLight ? 'on' : ''}`, type: 'button', role: 'switch', 'aria-checked': String(s.nightLight), onclick: () => winPelSettings.update({ nightLight: !s.nightLight }) }, h('span', { class: 'w11-toggle-knob' })),
        ),
        h(
          'div',
          { class: 'w11-card ws-setting-row' },
          h('div', {}, h('strong', {}, 'Dual-Boot Firmware (BIOS)'), h('p', { class: 'w11-muted small' }, `Restart to Solaris Energy Solutions BIOS to switch to ${os.name} (Linux).`)),
          h('button', { class: 'w11-btn primary', type: 'button', onclick: () => ctx.session.reboot() }, 'Restart now'),
        ),
      );
    };

    const renderAbout = () => {
      body.replaceChildren(
        h('h1', {}, 'About'),
        h(
          'div',
          { class: 'w11-card ws-specs' },
          h('h2', {}, 'Device specifications'),
          h('div', {}, h('span', { class: 'w11-muted' }, 'Device name'), h('strong', {}, 'WINPEL-PC')),
          h('div', {}, h('span', { class: 'w11-muted' }, 'Processor'), h('strong', {}, 'Coffee-powered Brain @ 3.00GHz (8 Cores)')),
          h('div', {}, h('span', { class: 'w11-muted' }, 'Installed RAM'), h('strong', {}, '16.0 GB')),
          h('div', {}, h('span', { class: 'w11-muted' }, 'Owner'), h('strong', {}, profile.fullName)),
        ),
        h(
          'div',
          { class: 'w11-card ws-specs' },
          h('h2', {}, 'Windows specifications'),
          h('div', {}, h('span', { class: 'w11-muted' }, 'Edition'), h('strong', {}, `${winOs.name} ${winOs.version}`)),
          h('div', {}, h('span', { class: 'w11-muted' }, 'OS build'), h('strong', {}, winOs.build)),
          h('div', {}, h('span', { class: 'w11-muted' }, 'Firmware'), h('strong', {}, 'Solaris Energy Solutions PELOPS Rev 2.06')),
          h('div', {}, h('span', { class: 'w11-muted' }, 'Dual-Boot Partner'), h('strong', {}, `${os.name} ${os.version} (Linux)`)),
        ),
      );
    };

    const renderNetwork = (s: WinPelSettings) => {
      const wifiOn = s.wifi && !s.airplaneMode;
      const connected = wifiOn && Boolean(s.wifiNetwork);
      const activeNet = s.wifiNetwork || DEFAULT_WIFI_NETWORK;
      const toolCard =
        netTool === 'diagnose'
          ? h(
            'div',
            { class: 'w11-card ws-net-tool' },
            h(
              'div',
              { class: 'ws-net-tool-head' },
              h('h2', {}, 'Network troubleshooter'),
              h('button', { class: 'w11-btn', type: 'button', onclick: runDiagnostics }, 'Run again'),
            ),
            h(
              'ul',
              { class: 'ws-net-steps' },
              ...diagState.steps.map((st) => h('li', {}, st)),
            ),
            diagState.status === 'running'
              ? h('p', { class: 'w11-muted small' }, 'Diagnosing connection...')
              : diagState.status === 'ok'
                ? h('p', { class: 'ws-net-ok' }, 'No network problems found. Your connection is working normally.')
                : diagState.status === 'issue'
                  ? h(
                    'div',
                    { class: 'ws-net-issue' },
                    h('p', {}, diagState.issue ?? 'Network connection is offline.'),
                    h(
                      'button',
                      {
                        class: 'w11-btn primary',
                        type: 'button',
                        onclick: () => {
                          winPelSettings.update({
                            airplaneMode: false,
                            wifi: true,
                            wifiNetwork: winPelSettings.get().wifiNetwork || DEFAULT_WIFI_NETWORK,
                          });
                          runDiagnostics();
                        },
                      },
                      'Turn on Wi-Fi',
                    ),
                  )
                  : null,
          )
          : netTool === 'speedtest'
            ? h(
              'div',
              { class: 'w11-card ws-net-tool' },
              h(
                'div',
                { class: 'ws-net-tool-head' },
                h('h2', {}, 'Speed test'),
                h('button', { class: 'w11-btn', type: 'button', onclick: runSpeedTest }, 'Test again'),
              ),
              speedState.status === 'offline'
                ? h('p', { class: 'w11-muted small' }, 'You are currently offline. Turn on Wi-Fi to run a speed test.')
                : h(
                  'div',
                  { class: 'ws-speed-wrap' },
                  h(
                    'div',
                    { class: 'ws-speed-bar' },
                    h('div', { class: 'ws-speed-fill', style: { width: `${speedState.progress}%` } }),
                  ),
                  h(
                    'div',
                    { class: 'ws-speed-metrics' },
                    h('div', {}, h('small', { class: 'w11-muted' }, 'Download'), h('strong', {}, `${speedState.down} Mbps`)),
                    h('div', {}, h('small', { class: 'w11-muted' }, 'Upload'), h('strong', {}, `${speedState.up} Mbps`)),
                    h('div', {}, h('small', { class: 'w11-muted' }, 'Latency'), h('strong', {}, `${speedState.ping} ms`)),
                  ),
                  h(
                    'p',
                    { class: 'w11-muted small' },
                    speedState.status === 'done'
                      ? `Completed on ${activeNet} (5 GHz) · Low latency`
                      : 'Measuring download and upload throughput...',
                  ),
                ),
            )
            : null;

      body.replaceChildren(
        h('h1', {}, 'Network & internet'),
        h(
          'div',
          { class: 'w11-card ws-setting-row' },
          h(
            'div',
            {},
            h('strong', {}, connected ? s.wifiNetwork : s.airplaneMode ? 'Airplane mode' : 'Not connected'),
            h('p', { class: 'w11-muted small' }, connected ? 'Connected, secured · Wi-Fi 6E (5 GHz)' : 'No internet access'),
          ),
          h('span', { class: `ws-net-badge ${connected ? 'on' : ''}` }, connected ? 'Connected' : 'Disconnected'),
        ),
        h(
          'div',
          { class: 'w11-card ws-setting-row' },
          h('div', {}, h('strong', {}, 'Wi-Fi'), h('p', { class: 'w11-muted small' }, 'Connect, manage known networks, metered network')),
          h('button', {
            class: `w11-toggle ${wifiOn ? 'on' : ''}`,
            type: 'button',
            role: 'switch',
            'aria-checked': String(wifiOn),
            onclick: () =>
              winPelSettings.update(
                wifiOn
                  ? { wifi: false }
                  : { wifi: true, airplaneMode: false, wifiNetwork: s.wifiNetwork || DEFAULT_WIFI_NETWORK },
              ),
          }, h('span', { class: 'w11-toggle-knob' })),
        ),
        h(
          'div',
          { class: 'w11-card ws-setting-row' },
          h('div', {}, h('strong', {}, 'Airplane mode'), h('p', { class: 'w11-muted small' }, 'Stop wireless communication')),
          h('button', {
            class: `w11-toggle ${s.airplaneMode ? 'on' : ''}`,
            type: 'button',
            role: 'switch',
            'aria-checked': String(s.airplaneMode),
            onclick: () => {
              const next = !s.airplaneMode;
              winPelSettings.update(
                next
                  ? { airplaneMode: true, wifi: false, bluetooth: false }
                  : { airplaneMode: false, wifi: true, wifiNetwork: s.wifiNetwork || DEFAULT_WIFI_NETWORK },
              );
            },
          }, h('span', { class: 'w11-toggle-knob' })),
        ),
        h(
          'div',
          { class: 'w11-card ws-setting-row' },
          h('div', {}, h('strong', {}, 'Network diagnostics & tools'), h('p', { class: 'w11-muted small' }, 'Troubleshoot connection issues or check network throughput.')),
          h(
            'div',
            { class: 'w11-actions' },
            h('button', { class: 'w11-btn', type: 'button', onclick: runDiagnostics }, 'Diagnose network'),
            h('button', { class: 'w11-btn primary', type: 'button', onclick: runSpeedTest }, 'Perform speed test'),
          ),
        ),
        ...(toolCard ? [toolCard] : []),
      );
    };

    const render = () => {
      const s = winPelSettings.get();
      renderNav();
      if (page === 'personalization') renderPersonalization(s);
      else if (page === 'taskbar') renderTaskbar(s);
      else if (page === 'network') renderNetwork(s);
      else if (page === 'system') renderSystem(s);
      else renderAbout();
    };

    render();
    if (netTool === 'diagnose') runDiagnostics();
    else if (netTool === 'speedtest') runSpeedTest();

    const unsub = winPelSettings.subscribe(render);
    return {
      el,
      title: 'Settings',
      reopen(nextArg?: string) {
        parseArg(nextArg);
        if (netTool === 'diagnose') runDiagnostics();
        else if (netTool === 'speedtest') runSpeedTest();
        else render();
      },
      onClose: () => {
        clearTimers();
        unsub();
      },
    };
  },
};

export const winPelApps: AppDefinition[] = [
  explorerApp,
  browserApp,
  terminalApp,
  resumeApp,
  projectsApp,
  aboutApp,
  contactApp,
  notepadApp,
  settingsApp,
];
