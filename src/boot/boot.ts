import { os, profile, projects, skills } from '../content/profile';
import { h, sleep } from '../utils/dom';
import { escapeHtml } from '../utils/text';

export interface BootOptions {
  fast?: boolean;
}

export async function runBoot(root: HTMLElement, opts: BootOptions = {}): Promise<void> {
  let skipped = false;
  const screen = h('div', { class: 'boot', role: 'presentation' });
  const hint = h('button', { class: 'boot-skip', type: 'button' }, 'Press any key to skip ⏭');
  root.replaceChildren(screen, hint);

  const skip = () => {
    skipped = true;
  };
  const wait = (ms: number) => (skipped ? Promise.resolve() : sleep(ms));
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== 'Enter' && !e.key.startsWith('Arrow')) skip();
  };
  window.addEventListener('keydown', onKey);
  hint.addEventListener('click', skip);
  screen.addEventListener('click', skip);

  try {
    if (!opts.fast) {
      await bios(screen, wait);
      await grub(screen, wait, () => skipped);
    }
    await kernelLog(screen, wait, opts.fast ?? false);
  } finally {
    window.removeEventListener('keydown', onKey);
  }
}

type Wait = (ms: number) => Promise<void>;

async function bios(screen: HTMLElement, wait: Wait) {
  screen.className = 'boot boot-bios';
  screen.replaceChildren();
  const add = (text: string, cls = '') => {
    const el = h('div', { class: cls }, text);
    screen.append(el);
    return el;
  };
  add(`${os.name} BIOS v1.0.26, An Energy Star Ally`, 'bios-title');
  add(`Copyright (C) 2026, ${profile.name} Systems, Inc.`);
  add('');
  await wait(250);
  add('Main Processor : Coffee-powered Brain @ 3.00GHz');
  const mem = add('Memory Testing : 0K');
  for (let k = 0; k <= 16384; k += 1024) {
    mem.textContent = `Memory Testing : ${k * 1024}K`;
    await wait(35);
  }
  mem.textContent += ' OK';
  add('');
  await wait(150);
  add(`Detecting Primary Master   ... PELOS-SSD ${Object.keys(skills).length}TB`);
  await wait(150);
  add(`Detecting Primary Slave    ... ${projects.length} Projects`);
  await wait(150);
  add('Detecting Secondary Master ... Curiosity Drive');
  add('');
  add('Press DEL to enter SETUP, F12 for Boot Menu', 'bios-foot');
  await wait(700);
}

async function grub(screen: HTMLElement, wait: Wait, isSkipped: () => boolean) {
  screen.className = 'boot boot-grub';
  const entries = [`*${os.name}`, `Advanced options for ${os.name}`, 'Memory test (memtest86+x64.efi)', 'UEFI Firmware Settings'];
  let selected = 0;
  const list = h('div', { class: 'grub-menu' });
  const render = () =>
    list.replaceChildren(
      ...entries.map((e, i) => h('div', { class: `grub-entry ${i === selected ? 'active' : ''}` }, e)),
    );
  render();
  const countdown = h('div', { class: 'grub-help' });
  screen.replaceChildren(
    h('div', { class: 'grub-title' }, 'GNU GRUB  version 2.12'),
    list,
    h('div', { class: 'grub-help' }, 'Use the ↑ and ↓ keys to select which entry is highlighted.'),
    h('div', { class: 'grub-help' }, "Press enter to boot the selected OS, 'e' to edit the commands before booting."),
    countdown,
  );

  let booted = false;
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'ArrowDown') selected = Math.min(entries.length - 1, selected + 1);
    else if (e.key === 'ArrowUp') selected = Math.max(0, selected - 1);
    else if (e.key === 'Enter') booted = true;
    render();
  };
  window.addEventListener('keydown', onKey);
  for (let s = 3; s > 0 && !booted && !isSkipped(); s--) {
    countdown.textContent = `The highlighted entry will be executed automatically in ${s}s.`;
    for (let t = 0; t < 10 && !booted && !isSkipped(); t++) await wait(100);
  }
  window.removeEventListener('keydown', onKey);
  screen.replaceChildren(h('div', {}, `Booting '${entries[0].replace('*', '')}'`), h('div', {}, ''), h('div', {}, `Loading Linux ${os.kernel} ...`), h('div', {}, 'Loading initial ramdisk ...'));
  await wait(600);
}

async function kernelLog(screen: HTMLElement, wait: Wait, fast: boolean) {
  screen.className = 'boot boot-log';
  screen.replaceChildren();
  const add = (html: string) => {
    screen.append(h('div', { html }));
    screen.scrollTop = screen.scrollHeight;
  };
  const ts = (n: number) => `[${n.toFixed(6).padStart(12)}] `;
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
  if (!fast) {
    let t = 0;
    for (const k of kernel) {
      add(`<span class="log-ts">${ts(t)}</span>${escapeHtml(k)}`);
      t += Math.random() * 0.4;
      await wait(70);
    }
    await wait(200);
  }
  for (const s of fast ? services.slice(-4) : services) {
    add(`<span class="log-ok">[  OK  ]</span> ${escapeHtml(s)}`);
    await wait(fast ? 60 : 120 + Math.random() * 120);
  }
  await wait(fast ? 150 : 400);
}
