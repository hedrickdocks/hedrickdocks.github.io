import { os, profile, projects, skills, winOs } from '../content/profile';
import { h, prefersReducedMotion, sleep } from '../utils/dom';
import { escapeHtml } from '../utils/text';
import { ENERGY_STAR_SVG, LOCK_BADGE_SVG } from './biosArt';
import {
  BOOT_ENTRIES,
  canBootEntry,
  initialSelectedIndex,
  moveBootSelection,
  type BootOsId,
} from './dualBoot';

type Wait = (ms: number) => Promise<void>;

export async function runBoot(root: HTMLElement): Promise<BootOsId> {
  const reduced = prefersReducedMotion();
  const screen = h('div', { class: 'boot boot-ami', role: 'presentation' });
  const skipBtn = h('button', { class: 'boot-skip', type: 'button' }, 'Skip POST ⏭');
  root.replaceChildren(screen, skipBtn);

  let postSkipped = false;
  const skipPost = () => {
    postSkipped = true;
  };
  const waitPost: Wait = (ms) => {
    if (postSkipped) return Promise.resolve();
    return sleep(reduced ? Math.min(ms, 25) : ms);
  };
  const onPostKey = (e: KeyboardEvent) => {
    if (e.key === ' ' || e.key === 'Escape' || e.key === 'F11') {
      e.preventDefault();
      skipPost();
    }
  };

  window.addEventListener('keydown', onPostKey);
  skipBtn.addEventListener('click', skipPost);
  screen.addEventListener('click', skipPost);

  try {
    await amiPost(screen, waitPost, () => postSkipped || reduced);
  } finally {
    window.removeEventListener('keydown', onPostKey);
    skipBtn.removeEventListener('click', skipPost);
    screen.removeEventListener('click', skipPost);
    skipBtn.remove();
  }

  const chosenOs = await amiBbsPopup(screen);

  let logSkipped = false;
  const skipLog = () => {
    logSkipped = true;
  };
  const waitLog: Wait = (ms) => (logSkipped ? Promise.resolve() : sleep(reduced ? Math.min(ms, 25) : ms));
  const logSkipBtn = h('button', { class: 'boot-skip', type: 'button', onclick: skipLog }, 'Skip ⏭');
  const onLogKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && !e.key.startsWith('Arrow')) skipLog();
  };
  root.append(logSkipBtn);
  window.addEventListener('keydown', onLogKey);
  screen.addEventListener('click', skipLog);

  try {
    if (chosenOs === 'winpel') await win11BootSplash(screen, waitLog);
    else await kernelLog(screen, waitLog);
  } finally {
    window.removeEventListener('keydown', onLogKey);
    screen.removeEventListener('click', skipLog);
    logSkipBtn.remove();
  }

  return chosenOs;
}

async function amiPost(screen: HTMLElement, wait: Wait, isFast: () => boolean) {
  screen.className = 'boot boot-ami';

  const header = h(
    'div',
    { class: 'ami-header' },
    h(
      'div',
      { class: 'ami-brand' },
      h('img', {
        class: 'ami-logo',
        src: '/dyson-sun-logo.jpg',
        alt: 'Solaris Energy Solutions Dyson Sun Logo',
        width: '130',
        height: '130',
      }),
      h(
        'div',
        { class: 'ami-brand-text' },
        h(
          'div',
          { class: 'ami-vendor' },
          h('span', {}, 'Solaris Energy'),
          h('span', {}, 'Solutions, Inc.'),
        ),
      ),
    ),
    h('div', { class: 'ami-energy', html: ENERGY_STAR_SVG }),
  );

  const body = h('div', { class: 'ami-body' });
  const footer = h(
    'div',
    { class: 'ami-footer' },
    h('div', { class: 'ami-prompt' }, 'Press DEL to run Setup, F11 for BBS POPUP'),
    h('div', { class: 'ami-build-id' }, '64-0100-000001-00101111-122026-PELOPS-A001'),
  );

  screen.replaceChildren(header, body, footer);

  const add = (text: string, cls = '') => {
    const el = h('div', { class: `ami-line ${cls}`.trim() }, text);
    body.append(el);
    return el;
  };

  await wait(160);
  add('PELOPS Firmware Systems(C) 2026 @hedrickdocks', 'ami-copy');
  add('');
  add('Dual-Boot BIOS Rev 2.06', 'ami-rev');
  add('CPU : Coffee-powered Brain @ 3.00GHz (x86_64)', 'ami-bright');
  add(' Speed : 3.00 GHz    Count : 8');
  add('');

  const mem = add('Memory Testing : 0K');
  if (isFast()) {
    mem.textContent = 'Memory Testing : 16777216K OK';
  } else {
    for (let k = 0; k <= 16384; k += 1024) {
      mem.textContent = `Memory Testing : ${k * 1024}K`;
      await wait(30);
    }
    mem.textContent = 'Memory Testing : 16777216K OK';
  }

  add('USB Devices total: 0 Drive, 1 Keyboard, 1 Mouse, 0 Hub');
  add('');
  await wait(140);

  add('Auto-Detecting Storage Controllers ...');
  await wait(150);
  add(
    `  NVMe 0M.2_1 : PELOS-LNX-SSD (${Object.keys(skills).length}TB)  [Bootable — ${os.name} ${os.version}]`,
    'ami-drive-ok',
  );
  await wait(150);
  add(
    `  NVMe 0M.2_2 : WINPEL-NT-SSD (${projects.length}00GB)  [Bootable — ${winOs.name} ${winOs.version}]`,
    'ami-drive-ok',
  );
  await wait(140);
  add('  SATA6G_1    : Curiosity-Archive Drive');
  add('');
  await wait(160);
  add('F11 BBS POPUP invoked — Loading Boot Device Menu ...', 'ami-accent');
  await wait(380);
}

function amiBbsPopup(screen: HTMLElement): Promise<BootOsId> {
  return new Promise((resolve) => {
    let selected = initialSelectedIndex(BOOT_ENTRIES);
    const list = h('div', {
      class: 'bbs-list',
      role: 'listbox',
      'aria-label': 'Select boot device',
    });

    const backdrop = h(
      'div',
      { class: 'bbs-backdrop' },
      h(
        'div',
        {
          class: 'bbs-dialog',
          role: 'dialog',
          'aria-modal': 'true',
          'aria-labelledby': 'bbs-dialog-title',
        },
        h(
          'div',
          { class: 'bbs-frame' },
          h('div', { id: 'bbs-dialog-title', class: 'bbs-title' }, 'Please select boot device:'),
          list,
          h('div', { class: 'bbs-divider', 'aria-hidden': 'true' }),
          h(
            'div',
            { class: 'bbs-help' },
            h('div', {}, '↑ and ↓ to move selection'),
            h('div', {}, 'ENTER or Click to select boot device'),
          ),
        ),
      ),
    );

    const finish = (id: BootOsId) => {
      window.removeEventListener('keydown', onKey);
      backdrop.remove();
      resolve(id);
    };

    const syncSelection = () => {
      const buttons = list.querySelectorAll<HTMLButtonElement>('button.bbs-entry');
      buttons.forEach((btn) => {
        const idx = Number(btn.dataset.idx);
        const isActive = idx === selected;
        btn.classList.toggle('active', isActive);
        btn.setAttribute('aria-selected', String(isActive));
      });
    };

    const render = () => {
      list.replaceChildren(
        ...BOOT_ENTRIES.map((entry, idx) => {
          if (entry.locked || !entry.selectable) {
            return h(
              'div',
              {
                class: 'bbs-entry locked',
                role: 'option',
                'aria-selected': 'false',
                'aria-disabled': 'true',
                tabindex: '-1',
              },
              h('span', { class: 'bbs-entry-label' }, entry.label),
              h(
                'span',
                { class: 'bbs-entry-lock' },
                h('span', { class: 'bbs-lock-icon', html: LOCK_BADGE_SVG }),
                entry.statusBadge ?? '[LOCKED]',
              ),
            );
          }

          const isActive = idx === selected;
          const btn = h(
            'button',
            {
              class: `bbs-entry ${isActive ? 'active' : ''}`.trim(),
              type: 'button',
              role: 'option',
              'data-idx': String(idx),
              'aria-selected': String(isActive),
              onpointerenter: () => {
                selected = idx;
                syncSelection();
              },
              onclick: () => {
                selected = idx;
                finish(entry.id);
              },
            },
            h('span', { class: 'bbs-entry-label' }, entry.label),
            h('span', { class: 'bbs-entry-device' }, entry.device),
          );
          return btn;
        }),
      );
    };

    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        selected = moveBootSelection(BOOT_ENTRIES, selected, 1);
        syncSelection();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        selected = moveBootSelection(BOOT_ENTRIES, selected, -1);
        syncSelection();
      } else if (e.key === 'Enter' || e.key === ' ') {
        if (canBootEntry(BOOT_ENTRIES, selected)) {
          e.preventDefault();
          finish(BOOT_ENTRIES[selected].id);
        }
      }
    };

    render();
    screen.append(backdrop);
    window.addEventListener('keydown', onKey);
    list.querySelector<HTMLButtonElement>('.bbs-entry.active')?.focus({ preventScroll: true });
  });
}

async function kernelLog(screen: HTMLElement, wait: Wait) {
  screen.className = 'boot boot-log';
  screen.replaceChildren();
  const add = (html: string) => {
    screen.append(h('div', { html }));
    screen.scrollTop = screen.scrollHeight;
  };
  const ts = (n: number) => `[${n.toFixed(6).padStart(12)}] `;

  add(`Booting '${escapeHtml(os.name)} ${escapeHtml(os.version)}' ...`);
  add(`Loading Linux ${escapeHtml(os.kernel)} ...`);
  add('Loading initial ramdisk ...');
  await wait(240);

  const kernel = [
    `Linux version ${os.kernel} (builder@${profile.hostname}) (gcc 13.2.0) #1 SMP PREEMPT_DYNAMIC`,
    'Command line: BOOT_IMAGE=/boot/vmlinuz root=UUID=c0ffee quiet splash portfolio=on',
    'KERNEL supported cpus: Intel GenuineIntel, AMD AuthenticAMD, Brain CoffeeLake',
    'Memory: 16384MB available (creativity: unlimited)',
    'ACPI: Added _OSI(Hire-Me)',
  ];
  const services = [
    'Started Journal Service.',
    'Mounted /home/guest (portfolio).',
    `Loaded ${Object.values(skills).flat().length} skills into memory.`,
    `Indexed ${projects.length} projects.`,
    'Started Network Manager.',
    'Reached target Coffee Brewed.',
    'Started Resume Daemon (resumed).',
    'Started Imposter Syndrome Suppressor.',
    'Started GNOME Display Manager (on standby).',
    'Reached target Multi-User System.',
  ];

  let t = 0;
  for (const k of kernel) {
    add(`<span class="log-ts">${ts(t)}</span>${escapeHtml(k)}`);
    t += Math.random() * 0.4;
    await wait(60);
  }
  await wait(160);
  for (const s of services) {
    add(`<span class="log-ok">[  OK  ]</span> ${escapeHtml(s)}`);
    await wait(90 + Math.random() * 90);
  }
  await wait(280);
}

const WIN11_BOOT_LOGO_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 88 88" aria-hidden="true">
  <rect x="0" y="0" width="41" height="41" fill="#0078d4"/>
  <rect x="47" y="0" width="41" height="41" fill="#0078d4"/>
  <rect x="0" y="47" width="41" height="41" fill="#0078d4"/>
  <rect x="47" y="47" width="41" height="41" fill="#0078d4"/>
</svg>`;

const WIN11_SPINNER_SVG = `<svg class="win11-spinner-svg" viewBox="0 0 44 44" aria-hidden="true">
  <circle class="win11-spinner-arc" cx="22" cy="22" r="18" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round"/>
</svg>`;

async function win11BootSplash(screen: HTMLElement, wait: Wait) {
  screen.className = 'boot boot-win11';
  screen.replaceChildren(
    h('div', { class: 'win11-boot-logo', html: WIN11_BOOT_LOGO_SVG }),
    h('div', { class: 'win11-spinner', role: 'status', 'aria-label': `Starting ${winOs.name}`, html: WIN11_SPINNER_SVG }),
  );
  await wait(1500);
}

export function renderWin11StateScreen(label?: string): HTMLElement {
  return h(
    'div',
    { class: 'screen screen-win11-state', role: 'status', 'aria-live': 'polite' },
    h('div', { class: 'win11-spinner', html: WIN11_SPINNER_SVG }),
    label ? h('p', { class: 'win11-state-label' }, label) : null,
  );
}
