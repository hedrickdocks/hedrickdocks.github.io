import { allApps } from './apps';
import { runBoot } from './boot/boot';
import { os, profile } from './content/profile';
import { createDesktop, type Desktop } from './desktop/desktop';
import { icons } from './desktop/icons';
import type { SessionActions } from './desktop/windowManager';
import { buildFileSystem } from './fs/vfs';
import { seedBinaries, type ShellHost } from './shell/shell';
import { TerminalView } from './terminal/terminal';
import { h, prefersReducedMotion, sleep, storageGet, storageSet } from './utils/dom';
import { cmdLink, span, urlLink } from './utils/text';
import './styles/main.css';

const app = document.getElementById('app')!;
const fs = buildFileSystem();
seedBinaries(fs);
let desktop: Desktop | null = null;
let tty: TerminalView | null = null;
let generation = 0;

const BANNER = String.raw`
 ____       _  ___  ____
|  _ \ ___ | |/ _ \/ ___|
| |_) / _ \| | | | \___ \
|  __/  __/| | |_| |___) |
|_|   \___||_|\___/|____/`.slice(1);

const session: SessionActions = {
  logout: () => void startTTY({ quick: true }),
  reboot: () => void boot(true),
  shutdown: () => void powerOff(),
};

const ttyHost: ShellHost = {
  inGUI: false,
  startGUI: () => void startGUI(),
  logout: () => void startTTY({ quick: true }),
  reboot: () => void boot(true),
  shutdown: () => void powerOff(),
  openFile: (_path, node) => {
    if (node.type === 'file' && node.kind === 'pdf' && node.url) {
      window.open(node.url, '_blank', 'noopener,noreferrer');
      return true;
    }
    return false;
  },
  openApp: () => false,
};

function teardown(): number {
  desktop?.destroy();
  tty?.destroy();
  desktop = null;
  tty = null;
  return ++generation;
}

function setHash(hash: string) {
  history.replaceState(null, '', hash ? `#${hash}` : location.pathname);
}

async function boot(fast: boolean) {
  const gen = teardown();
  setHash('');
  await runBoot(app, { fast });
  if (gen !== generation) return;
  storageSet('pelos.booted', '1');
  await startTTY({ quick: fast });
}

async function startTTY({ quick = false } = {}) {
  const gen = teardown();
  setHash('');
  const term = new TerminalView({
    fs,
    host: ttyHost,
    className: 'tty',
    chips: ['help', 'about', 'projects', 'skills', 'contact', 'startx'],
  });
  tty = term;
  const skip = h('button', { class: 'tty-skip', type: 'button', onclick: () => void startGUI() }, 'Skip to desktop →');
  app.replaceChildren(h('div', { class: 'screen screen-tty' }, term.el, skip));

  const d = (ms: number) => sleep(quick ? ms / 3 : ms);
  term.print(`${os.name} ${os.version} ${profile.hostname} tty1`);
  term.print('');
  await d(400);
  const login = term.print(`${profile.hostname} login: `);
  for (const ch of profile.username) {
    if (gen !== generation) return;
    login.textContent += ch;
    await d(110);
  }
  await d(250);
  term.print('Password: ');
  await d(600);
  if (gen !== generation) return;

  term.html(`<span class="t-accent t-bold">${BANNER}</span>`);
  term.print('');
  term.print(`Welcome to ${os.name} ${os.version} (GNU/Linux ${os.kernel} x86_64)`);
  term.print('');
  term.html(` * Portfolio:  ${urlLink('https://hedrickdocks.github.io/', 'hedrickdocks.github.io')}`);
  term.html(` * GitHub:     ${urlLink('https://github.com/hedrickdocks', 'github.com/hedrickdocks')}`);
  term.print('');
  term.print(`Last login: ${new Date().toDateString()} from 127.0.0.1`, 't-dim');
  term.print('');
  term.html(`Hi, I'm ${span('t-bold', profile.name)} — ${span('t-accent', profile.title)}.`);
  term.html(`Type ${cmdLink('help')} to see what you can do, or ${cmdLink('startx')} to launch the desktop.`);
  term.print('');
  term.ready();
}

async function startGUI() {
  const gen = teardown();
  setHash('desktop');
  app.replaceChildren(
    h(
      'div',
      { class: 'screen screen-splash' },
      h('div', { class: 'splash-logo', html: icons.logo }),
      h('div', { class: 'splash-name' }, os.name),
      h('div', { class: 'splash-dots' }, h('i'), h('i'), h('i'), h('i'), h('i')),
    ),
  );
  await sleep(prefersReducedMotion() ? 200 : 1600);
  if (gen !== generation) return;
  desktop = createDesktop(fs, session, allApps);
  app.replaceChildren(desktop.el);
}

async function powerOff() {
  const gen = teardown();
  setHash('');
  const screen = h('div', { class: 'boot boot-log' });
  app.replaceChildren(screen);
  for (const s of ['Stopped GNOME Display Manager.', 'Stopped Resume Daemon.', 'Unmounted /home/guest.', 'Reached target Power-Off.']) {
    screen.append(h('div', { html: `<span class="log-ok">[  OK  ]</span> ${s}` }));
    await sleep(220);
    if (gen !== generation) return;
  }
  await sleep(400);
  if (gen !== generation) return;
  app.replaceChildren(
    h(
      'div',
      { class: 'screen screen-off' },
      h('button', { class: 'power-on', type: 'button', 'aria-label': 'Power on', html: icons.power, onclick: () => void boot(true) }),
      h('p', {}, 'Thanks for visiting! Press to power on.'),
    ),
  );
}

const hash = location.hash.slice(1);
if (hash === 'desktop') void startGUI();
else if (hash === 'terminal') void startTTY({ quick: true });
else void boot(storageGet('pelos.booted') === '1' || prefersReducedMotion());
