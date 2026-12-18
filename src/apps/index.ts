import { education, experience, os, profile, projects, skills, socials } from '../content/profile';
import { HOME, basename, displayPath, resolvePath, type FsNode } from '../fs/vfs';
import { icons } from '../desktop/icons';
import type { AppContext, AppDefinition } from '../desktop/windowManager';
import { TerminalView } from '../terminal/terminal';
import { h } from '../utils/dom';
import { cmdLink, escapeHtml, renderMarkdown } from '../utils/text';
import { settingsApp } from './settings';

const extLink = (url: string, label: string, cls = 'btn') =>
  h('a', { class: cls, href: url, target: '_blank', rel: 'noopener noreferrer' }, label);

const tag = (t: string) => h('span', { class: 'tag' }, t);

const about: AppDefinition = {
  id: 'about',
  name: 'About Me',
  icon: icons.about,
  width: 680,
  height: 560,
  create(ctx) {
    const el = h(
      'div',
      { class: 'app app-about scroll' },
      h(
        'div',
        { class: 'about-hero' },
        h('div', { class: 'about-avatar' }, profile.avatarInitials),
        h('div', {}, h('h1', {}, profile.fullName), h('p', { class: 'accent' }, profile.title), h('p', { class: 'muted' }, `📍 ${profile.location}`)),
      ),
      h('p', { class: 'about-summary' }, profile.summary),
      h('h2', {}, 'Highlights'),
      h('ul', { class: 'about-list' }, profile.highlights.map((x) => h('li', {}, x))),
      h('h2', {}, 'Skills'),
      h(
        'div',
        { class: 'skill-groups' },
        Object.entries(skills).map(([group, items]) =>
          h('div', { class: 'skill-group' }, h('h3', {}, group), h('div', { class: 'tags' }, items.map(tag))),
        ),
      ),
      h(
        'div',
        { class: 'about-actions' },
        h('button', { class: 'btn primary', type: 'button', onclick: () => ctx.wm.open('projects') }, 'View Projects'),
        h('button', { class: 'btn', type: 'button', onclick: () => ctx.wm.open('resume') }, 'Resume'),
        h('button', { class: 'btn', type: 'button', onclick: () => ctx.wm.open('contact') }, 'Contact Me'),
      ),
    );
    return { el };
  },
};

function fileIcon(node: FsNode, path: string): string {
  if (node.type === 'dir') return path === HOME ? icons.home : icons.folder;
  if (node.kind === 'pdf') return icons.resume;
  if (node.kind === 'markdown') return icons.markdown;
  return icons.text;
}

const files: AppDefinition = {
  id: 'files',
  name: 'Files',
  icon: icons.files,
  width: 800,
  height: 520,
  create(ctx: AppContext, arg) {
    let cwd = arg && ctx.fs.isDir(arg) ? arg : HOME;
    const back: string[] = [];
    const fwd: string[] = [];

    const backBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Back', html: icons.back, onclick: () => go(back.pop()!, 'back') });
    const fwdBtn = h('button', { class: 'icon-btn', type: 'button', 'aria-label': 'Forward', html: icons.forward, onclick: () => go(fwd.pop()!, 'fwd') });
    const crumbs = h('div', { class: 'files-path' });
    const grid = h('div', { class: 'files-grid', role: 'list' });
    const statusBar = h('div', { class: 'files-status' });

    const places: [string, string, string][] = [
      ['Home', HOME, icons.home],
      ['Desktop', `${HOME}/Desktop`, icons.folder],
      ['Documents', `${HOME}/Documents`, icons.folder],
      ['Downloads', `${HOME}/Downloads`, icons.folder],
      ['Projects', `${HOME}/Projects`, icons.folder],
      ['Computer', '/', icons.folder],
    ];
    const sidebar = h(
      'aside',
      { class: 'files-sidebar' },
      places.map(([label, path, icon]) =>
        h('button', { class: 'files-place', type: 'button', 'data-path': path, onclick: () => go(path) }, h('span', { html: icon }), label),
      ),
      h('div', { class: 'files-place disabled' }, h('span', { html: icons.trash }), 'Trash'),
    );

    function go(path: string, via?: 'back' | 'fwd') {
      if (!path || !ctx.fs.isDir(path)) return;
      if (path !== cwd) {
        if (via === 'back') fwd.push(cwd);
        else {
          back.push(cwd);
          if (via !== 'fwd') fwd.length = 0;
        }
      }
      cwd = path;
      render();
    }

    function render() {
      backBtn.toggleAttribute('disabled', !back.length);
      fwdBtn.toggleAttribute('disabled', !fwd.length);
      ctx.setTitle(cwd === HOME ? 'Home' : basename(cwd));

      const parts = cwd === '/' ? [] : cwd.split('/').filter(Boolean);
      crumbs.replaceChildren(
        h('button', { class: 'crumb', type: 'button', onclick: () => go('/') }, 'Computer'),
        ...parts.map((p, i) => {
          const path = '/' + parts.slice(0, i + 1).join('/');
          return h('button', { class: `crumb ${i === parts.length - 1 ? 'current' : ''}`, type: 'button', onclick: () => go(path) }, path === HOME ? 'Home' : p);
        }),
      );
      for (const btn of sidebar.querySelectorAll<HTMLElement>('[data-path]')) btn.classList.toggle('active', btn.dataset.path === cwd);

      const items = ctx.fs.list(cwd);
      grid.replaceChildren(
        ...items.map((node) => {
          const path = resolvePath(cwd, node.name);
          const open = () => (node.type === 'dir' ? go(path) : ctx.wm.openFile(path, node));
          const item = h(
            'button',
            { class: 'files-item', type: 'button', role: 'listitem', title: displayPath(path) },
            h('span', { class: 'files-item-icon', html: fileIcon(node, path) }),
            h('span', { class: 'files-item-name' }, node.name),
          );
          item.addEventListener('click', () => {
            grid.querySelectorAll('.selected').forEach((n) => n.classList.remove('selected'));
            item.classList.add('selected');
            if (matchMedia('(pointer: coarse)').matches) open();
          });
          item.addEventListener('dblclick', open);
          item.addEventListener('keydown', (e) => e.key === 'Enter' && (e.preventDefault(), open()));
          return item;
        }),
      );
      if (!items.length) grid.append(h('div', { class: 'files-empty' }, 'Folder is empty'));
      statusBar.textContent = `${items.length} item${items.length === 1 ? '' : 's'}`;
    }

    const el = h(
      'div',
      { class: 'app app-files' },
      h('div', { class: 'files-toolbar' }, backBtn, fwdBtn, crumbs),
      h('div', { class: 'files-main' }, sidebar, h('div', { class: 'files-content scroll' }, grid)),
      statusBar,
    );
    render();
    return { el, reopen: (p) => p && go(p) };
  },
};

const projectsApp: AppDefinition = {
  id: 'projects',
  name: 'Projects',
  icon: icons.projects,
  width: 860,
  height: 580,
  create(ctx) {
    const el = h(
      'div',
      { class: 'app app-projects scroll' },
      h('div', { class: 'projects-head' }, h('h1', {}, 'Projects'), h('p', { class: 'muted' }, `${projects.length} things I have built`)),
      h(
        'div',
        { class: 'project-cards' },
        projects.map((p) =>
          h(
            'article',
            { class: 'project-card' },
            h('div', { class: 'project-banner' }, h('span', {}, p.name.slice(0, 1)), h('small', {}, p.year)),
            h(
              'div',
              { class: 'project-body' },
              h('h2', {}, p.name),
              h('p', { class: 'accent' }, p.tagline),
              h('p', { class: 'project-desc' }, p.description),
              h('div', { class: 'tags' }, p.tech.map(tag)),
              h(
                'div',
                { class: 'project-actions' },
                p.github ? extLink(p.github, 'Source') : null,
                p.demo ? extLink(p.demo, 'Live Demo', 'btn primary') : null,
                h('button', { class: 'btn ghost', type: 'button', onclick: () => ctx.wm.open('text', `${HOME}/Projects/${p.slug}.md`) }, 'Read more'),
              ),
            ),
          ),
        ),
      ),
    );
    return { el };
  },
};

const terminal: AppDefinition = {
  id: 'terminal',
  name: 'Terminal',
  icon: icons.terminal,
  width: 720,
  height: 440,
  multi: true,
  create(ctx) {
    const term = new TerminalView({
      fs: ctx.fs,
      className: 'terminal-app',
      host: {
        inGUI: true,
        startGUI: () => undefined,
        logout: () => ctx.close(),
        reboot: () => ctx.session.reboot(),
        shutdown: () => ctx.session.shutdown(),
        openFile: (path, node) => ctx.wm.openFile(path, node),
        openApp: (id) => !!ctx.wm.open(id),
      },
    });
    const updateTitle = () => ctx.setTitle(`${term.shell.user}@${term.shell.hostname}: ${term.shell.promptPath}`);
    term.html(`Welcome to ${escapeHtml(os.name)} Terminal. Type ${cmdLink('help')} to get started.`);
    term.ready();
    term.el.addEventListener('keyup', updateTitle);
    term.el.addEventListener('click', () => setTimeout(updateTitle, 50));
    return {
      el: term.el,
      title: `${term.shell.user}@${term.shell.hostname}: ~`,
      onFocus: () => setTimeout(() => term.focus(), 0),
      onClose: () => term.destroy(),
    };
  },
};

const resume: AppDefinition = {
  id: 'resume',
  name: 'Document Viewer',
  icon: icons.resume,
  width: 760,
  height: 620,
  create() {
    const page = h(
      'article',
      { class: 'resume-page' },
      h('header', {}, h('h1', {}, profile.fullName), h('p', {}, `${profile.title} · ${profile.location} · ${profile.email}`)),
      h('section', {}, h('h2', {}, 'Summary'), h('p', {}, profile.summary)),
      h(
        'section',
        {},
        h('h2', {}, 'Experience'),
        experience.map((e) =>
          h('div', { class: 'resume-item' }, h('div', { class: 'resume-row' }, h('strong', {}, `${e.role} — ${e.company}`), h('span', {}, e.period)), h('ul', {}, e.points.map((p) => h('li', {}, p)))),
        ),
      ),
      h(
        'section',
        {},
        h('h2', {}, 'Projects'),
        projects.map((p) => h('div', { class: 'resume-item' }, h('div', { class: 'resume-row' }, h('strong', {}, p.name), h('span', {}, p.year)), h('p', {}, p.tagline))),
      ),
      h('section', {}, h('h2', {}, 'Skills'), Object.entries(skills).map(([g, items]) => h('p', {}, h('strong', {}, `${g}: `), items.join(', ')))),
      h(
        'section',
        {},
        h('h2', {}, 'Education'),
        education.map((e) => h('div', { class: 'resume-row' }, h('span', {}, h('strong', {}, e.degree), ` — ${e.school}`), h('span', {}, e.period))),
      ),
    );
    const el = h(
      'div',
      { class: 'app app-resume' },
      h(
        'div',
        { class: 'resume-toolbar' },
        h('span', { class: 'muted' }, 'resume.pdf'),
        h('div', { class: 'spacer' }),
        h('a', { class: 'btn', href: os.resumeUrl, download: 'resume.pdf' }, h('span', { html: icons.download }), 'Download PDF'),
        h('a', { class: 'btn', href: os.resumeUrl, target: '_blank', rel: 'noopener noreferrer' }, h('span', { html: icons.external }), 'Open'),
      ),
      h('div', { class: 'resume-scroll scroll' }, page),
    );
    return { el, title: 'resume.pdf — Document Viewer' };
  },
};

const contact: AppDefinition = {
  id: 'contact',
  name: 'Contact',
  icon: icons.contact,
  width: 620,
  height: 560,
  create() {
    const name = h('input', { name: 'name', required: true, placeholder: 'Your name', autocomplete: 'name' });
    const subject = h('input', { name: 'subject', required: true, placeholder: "Let's work together" });
    const message = h('textarea', { name: 'message', required: true, rows: 6, placeholder: 'Hi Hedrick, …' });
    const form = h(
      'form',
      { class: 'contact-form' },
      h('label', {}, 'Name', name),
      h('label', {}, 'Subject', subject),
      h('label', {}, 'Message', message),
      h('button', { class: 'btn primary', type: 'submit' }, 'Send Email'),
      h('p', { class: 'muted small' }, 'This opens your email app with the message ready to send.'),
    );
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      const body = `${message.value}\n\n— ${name.value}`;
      window.location.href = `mailto:${profile.email}?subject=${encodeURIComponent(subject.value)}&body=${encodeURIComponent(body)}`;
    });
    const el = h(
      'div',
      { class: 'app app-contact scroll' },
      h('h1', {}, 'Get in touch'),
      h('p', { class: 'muted' }, "I'm open to opportunities, collaborations and a good chat about tech."),
      h('div', { class: 'social-list' }, socials.map((s) => extLink(s.url, `${s.label} · ${s.handle}`, 'social-link'))),
      form,
    );
    return { el };
  },
};

const text: AppDefinition = {
  id: 'text',
  name: 'Text Editor',
  icon: icons.text,
  width: 680,
  height: 520,
  multi: true,
  create(ctx, arg) {
    const path = arg ?? `${HOME}/Documents/README.md`;
    const node = ctx.fs.get(path);
    const body = h('div', { class: 'text-body scroll' });
    if (!node || node.type !== 'file') body.append(h('p', { class: 'muted' }, `Could not open ${path}`));
    else if (node.kind === 'markdown') body.append(h('div', { class: 'markdown', html: renderMarkdown(node.content) }));
    else body.append(h('pre', { class: 'plain' }, node.content));
    const el = h('div', { class: 'app app-text' }, body);
    return { el, title: `${basename(path)} — ${displayPath(path).replace(/\/[^/]+$/, '') || '/'}` };
  },
};

export const allApps: AppDefinition[] = [files, terminal, about, projectsApp, resume, contact, settingsApp, text];
