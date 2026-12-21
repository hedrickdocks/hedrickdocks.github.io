import { allApps } from './apps';
import { renderWin11StateScreen, runBoot } from './boot/boot';
import {
  LEGACY_BOOT_KEY,
  SESSION_KEY,
  isSessionActive,
  parseSession,
  serializeSession,
  type BootOsId,
  type BootScreen,
} from './boot/dualBoot';
import { os, profile } from './content/profile';
import { createDesktop, type Desktop } from './desktop/desktop';
import { icons } from './desktop/icons';
import type { SessionActions } from './desktop/windowManager';
import { buildFileSystem } from './fs/vfs';
import { seedBinaries, type ShellHost } from './shell/shell';
import { TerminalView } from './terminal/terminal';
import { h, prefersReducedMotion, sleep, storageGet, storageRemove, storageSet } from './utils/dom';
import { cmdLink, span, urlLink } from './utils/text';
import { createWinPelDesktop } from './winpel/desktop';
import './styles/main.css';
import './styles/win11.css';

const app = document.getElementById('app')!;
const fs = buildFileSystem();
seedBinaries(fs);
let desktop: Desktop | null = null;
let tty: TerminalView | null = null;
let generation = 0;
let activeOs: BootOsId = 'pelos';
let currentMode: 'boot' | 'tty' | 'desktop' | 'off' = 'boot';
let lastActivityTouch = 0;

const BANNER = String.raw`
 ____       _  ___  ____
|  _ \ ___ | |/ _ \/ ___|
| |_) / _ \| | | | \___ \
|  __/  __/| | |_| |___) |
|_|   \___||_|\___/|____/`.slice(1);

function invalidateSession() {
  storageRemove(SESSION_KEY);
  storageRemove(LEGACY_BOOT_KEY);
  lastActivityTouch = 0;
}

function touchSession(screen: BootScreen, osId: BootOsId = activeOs, force = false) {
  const now = Date.now();
  if (!force && now - lastActivityTouch < 60_000) return;
  lastActivityTouch = now;
  storageSet(SESSION_KEY, serializeSession(screen, osId, now));
}

const session: SessionActions = {
  logout: () => void startTTY({ quick: true }),
  reboot: () => {
    invalidateSession();
    void boot();
  },
  shutdown: () => void powerOff('pelos'),
};

const winSession: SessionActions = {
  logout: () => void startWinPel(),
  reboot: () => void restartFromWinPel(),
  shutdown: () => void powerOff('winpel'),
};

const ttyHost: ShellHost = {
  inGUI: false,
  startGUI: () => void startGUI(),
  logout: () => void startTTY({ quick: true }),
  reboot: () => {
    invalidateSession();
    void boot();
  },
  shutdown: () => void powerOff('pelos'),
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

async function boot() {
  const gen = teardown();
  currentMode = 'boot';
  setHash('');
  const chosenOs = await runBoot(app);
  if (gen !== generation) return;
  if (chosenOs === 'winpel') {
    await startWinPel();
  } else {
    activeOs = 'pelos';
    touchSession('tty', 'pelos', true);
    await startTTY({ quick: false });
  }
}

async function startWinPel() {
  const gen = teardown();
  activeOs = 'winpel';
  currentMode = 'desktop';
  touchSession('desktop', 'winpel', true);
  setHash('winpel');
  desktop = createWinPelDesktop(fs, winSession);
  if (gen !== generation) return;
  app.replaceChildren(desktop.el);
}

async function restartFromWinPel() {
  const gen = teardown();
  currentMode = 'boot';
  invalidateSession();
  setHash('');
  app.replaceChildren(renderWin11StateScreen('Restarting'));
  await sleep(prefersReducedMotion() ? 150 : 750);
  if (gen !== generation) return;
  await boot();
}

async function startTTY({ quick = false } = {}) {
  const gen = teardown();
  activeOs = 'pelos';
  currentMode = 'tty';
  touchSession('tty', 'pelos', true);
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

async function startGUI({ skipSplash = false } = {}) {
  const gen = teardown();
  activeOs = 'pelos';
  currentMode = 'desktop';
  touchSession('desktop', 'pelos', true);
  setHash('desktop');
  if (!skipSplash) {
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
  }
  desktop = createDesktop(fs, session, allApps);
  app.replaceChildren(desktop.el);
}

async function powerOff(fromOs: BootOsId = 'pelos') {
  const gen = teardown();
  currentMode = 'off';
  invalidateSession();
  setHash('');
  if (fromOs === 'winpel') {
    app.replaceChildren(renderWin11StateScreen('Shutting down'));
    await sleep(prefersReducedMotion() ? 150 : 900);
    if (gen !== generation) return;
  } else {
    const screen = h('div', { class: 'boot boot-log' });
    app.replaceChildren(screen);
    for (const s of ['Stopped GNOME Display Manager.', 'Stopped Resume Daemon.', 'Unmounted /home/guest.', 'Reached target Power-Off.']) {
      screen.append(h('div', { html: `<span class="log-ok">[  OK  ]</span> ${s}` }));
      await sleep(220);
      if (gen !== generation) return;
    }
    await sleep(400);
    if (gen !== generation) return;
  }
  app.replaceChildren(
    h(
      'div',
      { class: 'screen screen-off' },
      h('button', { class: 'power-on', type: 'button', 'aria-label': 'Power on', html: icons.power, onclick: () => void boot() }),
      h('p', {}, 'Thanks for visiting! Press to power on.'),
    ),
  );
}

const onActivity = () => {
  if (currentMode === 'desktop' || currentMode === 'tty') {
    touchSession(currentMode, activeOs);
  }
};
window.addEventListener('pointerdown', onActivity, { passive: true });
window.addEventListener('keydown', onActivity, { passive: true });

document.addEventListener('visibilitychange', () => {
  if (
    document.visibilityState === 'visible' &&
    (currentMode === 'desktop' || currentMode === 'tty') &&
    !isSessionActive(storageGet(SESSION_KEY))
  ) {
    invalidateSession();
    void boot();
  }
});

const activeSession = parseSession(storageGet(SESSION_KEY));
const hash = location.hash.slice(1);
if (activeSession) {
  if (activeSession.os === 'winpel') {
    void startWinPel();
  } else {
    const targetScreen: BootScreen = hash === 'desktop' ? 'desktop' : hash === 'terminal' ? 'tty' : activeSession.screen;
    if (targetScreen === 'desktop') void startGUI({ skipSplash: true });
    else void startTTY({ quick: true });
  }
} else {
  invalidateSession();
  void boot();
}
