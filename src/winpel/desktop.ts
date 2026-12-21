import type { Desktop } from '../desktop/desktop';
import {
  boxesIntersect,
  defaultGridSlots,
  fitSlotsToBounds,
  normalizeSelectionBox,
  parseAppOrder,
  parseGridSlots,
  type Box,
  type GridSlot,
  type Point,
} from '../desktop/layout';
import { WindowManager, type AppDefinition, type SessionActions } from '../desktop/windowManager';
import { os, profile, projects } from '../content/profile';
import { HOME, type VFS } from '../fs/vfs';
import { h, isMobile, storageGet, storageSet } from '../utils/dom';
import { winPelApps } from './apps';
import { win11GridMetrics, win11SlotToPoint, win11SnapGroupToGrid } from './grid';
import { winIcons } from './icons';
import { WIN11_ACCENTS, WIN11_WALLPAPERS, winPelSettings, type WinPelSettings } from './settings';

const DEFAULT_PINNED = ['explorer', 'terminal', 'resume', 'projects', 'about', 'contact', 'notepad', 'settings'];
const DRAG_THRESHOLD = 5;

interface WinDesktopIcon {
  id: string;
  label: string;
  icon: string;
  open: () => void;
}

export function createWinPelDesktop(fs: VFS, session: SessionActions): Desktop {
  const wm = new WindowManager(fs, session, {
    snapLayouts: true,
    captionIcons: {
      minimize: winIcons.minimize,
      maximize: winIcons.maximize,
      restore: winIcons.restore,
      close: winIcons.close,
    },
    openFile: (path, node) => {
      if (node.type === 'dir') return !!wm.open('explorer', path);
      if (node.kind === 'pdf') return !!wm.open('resume');
      return !!wm.open('notepad', path);
    },
  });
  wm.register(...winPelApps);

  const cleanups: (() => void)[] = [];
  const root = h('div', { class: 'desktop win11-desktop', 'data-theme': winPelSettings.get().theme });

  // Brightness & Night Light filter overlay
  const displayFilter = h('div', { class: 'w11-display-filter', 'aria-hidden': 'true' });

  // Desktop icons
  const desktopIcons: WinDesktopIcon[] = [
    { id: 'this-pc', label: 'This PC', icon: winIcons.thisPc, open: () => wm.open('explorer', 'this-pc') },
    { id: 'recycle-bin', label: 'Recycle Bin', icon: winIcons.recycleBin, open: () => wm.open('explorer', 'recycle-bin') },
    { id: 'about', label: 'About Me', icon: winIcons.about, open: () => wm.open('about') },
    { id: 'projects', label: 'Projects', icon: winIcons.projects, open: () => wm.open('projects') },
    { id: 'resume', label: 'resume.pdf', icon: winIcons.pdf, open: () => wm.open('resume') },
    { id: 'contact', label: 'Contact', icon: winIcons.contact, open: () => wm.open('contact') },
    { id: 'terminal', label: 'Terminal', icon: winIcons.terminal, open: () => wm.open('terminal') },
  ];
  const allDesktopIds = desktopIcons.map((d) => d.id);
  let iconSlots: Record<string, GridSlot> = parseGridSlots(storageGet('winpel.iconSlots'), allDesktopIds) ?? {};
  let iconPositions: Record<string, Point> = {};
  const selectedIds = new Set<string>();
  let layoutInitialized = false;

  const ghostLayer = h('div', { class: 'w11-grid-ghosts', 'aria-hidden': 'true' });
  const rubberband = h('div', { class: 'w11-rubberband', hidden: true });
  const iconGrid = h('div', { class: 'w11-desktop-icons' });
  const iconButtons = new Map<string, HTMLButtonElement>();
  const workArea = h('main', { class: 'w11-work-area' }, ghostLayer, iconGrid, rubberband, wm.layer);

  const measureWorkArea = () => ({
    w: workArea.clientWidth || window.innerWidth,
    h: workArea.clientHeight || Math.max(320, window.innerHeight - 43),
  });

  const syncSelection = () => {
    for (const [id, btn] of iconButtons) btn.classList.toggle('selected', selectedIds.has(id));
  };

  const currentGrid = () => {
    const { w, h: bh } = measureWorkArea();
    return win11GridMetrics(w, bh, winPelSettings.get().iconSize, isMobile());
  };

  const applyIconLayout = (reset = false) => {
    const m = currentGrid();
    iconGrid.style.setProperty('--icon-w', `${m.iconW}px`);
    iconGrid.style.setProperty('--icon-h', `${m.iconH}px`);
    iconGrid.style.setProperty('--icon-img', `${m.imgSize}px`);
    iconGrid.style.setProperty('--icon-font', `${m.fontSize}px`);
    ghostLayer.style.setProperty('--icon-w', `${m.iconW}px`);
    ghostLayer.style.setProperty('--icon-h', `${m.iconH}px`);

    if (reset || !layoutInitialized) {
      const defaults = defaultGridSlots(allDesktopIds, m.cols, m.rows, 'top-left', isMobile());
      iconSlots = reset ? defaults : fitSlotsToBounds(allDesktopIds, { ...defaults, ...iconSlots }, m.cols, m.rows, 'top-left', isMobile());
      layoutInitialized = true;
    } else {
      iconSlots = fitSlotsToBounds(allDesktopIds, iconSlots, m.cols, m.rows, 'top-left', isMobile());
    }
    iconPositions = {};
    for (const di of desktopIcons) {
      const btn = iconButtons.get(di.id);
      if (!btn) continue;
      const pos = win11SlotToPoint(iconSlots[di.id] ?? { col: 0, row: 0 }, m);
      iconPositions[di.id] = pos;
      btn.style.left = `${pos.x}px`;
      btn.style.top = `${pos.y}px`;
    }
    syncSelection();
  };

  const renderGhosts = (slots: Record<string, GridSlot>, ids: readonly string[]) => {
    const m = currentGrid();
    ghostLayer.replaceChildren(
      ...ids.map((id) => {
        const pt = win11SlotToPoint(slots[id], m);
        return h('div', { class: 'w11-grid-ghost', style: { left: `${pt.x}px`, top: `${pt.y}px` } });
      }),
    );
  };

  for (const di of desktopIcons) {
    let suppressClick = false;
    const btn = h(
      'button',
      {
        class: 'w11-desktop-icon',
        type: 'button',
        'data-icon-id': di.id,
        'aria-label': `${di.label}. Double-click or press Enter to open.`,
      },
      h('span', { class: 'w11-desktop-icon-img', html: di.icon }),
      h('span', { class: 'w11-desktop-icon-label' }, di.label),
    );
    iconButtons.set(di.id, btn);

    btn.addEventListener('click', (e) => {
      if (suppressClick) {
        suppressClick = false;
        e.preventDefault();
        e.stopImmediatePropagation();
        return;
      }
      if (e.ctrlKey) {
        if (selectedIds.has(di.id)) selectedIds.delete(di.id);
        else selectedIds.add(di.id);
        syncSelection();
        return;
      }
      selectedIds.clear();
      selectedIds.add(di.id);
      syncSelection();
      if (isMobile()) di.open();
    });

    btn.addEventListener('dblclick', () => {
      if (!suppressClick) di.open();
    });

    btn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' && !e.altKey) {
        e.preventDefault();
        di.open();
        return;
      }
      if (!e.altKey) return;
      const deltas: Record<string, [number, number]> = {
        ArrowLeft: [-1, 0],
        ArrowRight: [1, 0],
        ArrowUp: [0, -1],
        ArrowDown: [0, 1],
      };
      const delta = deltas[e.key];
      if (!delta) return;
      e.preventDefault();
      if (!layoutInitialized) applyIconLayout();
      const m = currentGrid();
      const moving = selectedIds.has(di.id) ? [...selectedIds] : [di.id];
      const targets: Record<string, Point> = {};
      for (const id of moving) {
        const cur = iconPositions[id] ?? { x: 8, y: 8 };
        targets[id] = { x: cur.x + delta[0] * m.cellW, y: cur.y + delta[1] * m.cellH };
      }
      iconSlots = win11SnapGroupToGrid(moving, targets, iconSlots, m);
      applyIconLayout(false);
      storageSet('winpel.iconSlots', JSON.stringify(iconSlots));
    });

    let ptr: number | null = null;
    let sx = 0;
    let sy = 0;
    let dragging = false;
    let movingIds: string[] = [];
    let origins: Record<string, Point> = {};
    let previewSlots: Record<string, GridSlot> | null = null;

    const clearDrag = () => {
      for (const id of movingIds) {
        const el = iconButtons.get(id);
        if (el) {
          el.classList.remove('dragging');
          el.style.translate = '';
        }
      }
      ghostLayer.replaceChildren();
    };

    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || ptr !== null) return;
      e.stopPropagation();
      if (!layoutInitialized) applyIconLayout();
      ptr = e.pointerId;
      sx = e.clientX;
      sy = e.clientY;
      dragging = false;
      previewSlots = null;
      btn.setPointerCapture(e.pointerId);
    });

    btn.addEventListener('pointermove', (e) => {
      if (e.pointerId !== ptr || !btn.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      if (!dragging) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        dragging = true;
        suppressClick = true;
        closeAllFlyouts();
        if (!selectedIds.has(di.id)) {
          selectedIds.clear();
          selectedIds.add(di.id);
          syncSelection();
        }
        movingIds = [...selectedIds];
        origins = {};
        for (const id of movingIds) {
          origins[id] = { ...(iconPositions[id] ?? { x: 14, y: 14 }) };
          iconButtons.get(id)?.classList.add('dragging');
        }
      }
      const m = currentGrid();
      const targets: Record<string, Point> = {};
      for (const id of movingIds) {
        const o = origins[id];
        const el = iconButtons.get(id);
        if (!o || !el) continue;
        targets[id] = { x: o.x + dx, y: o.y + dy };
        el.style.translate = `${dx}px ${dy}px`;
      }
      previewSlots = win11SnapGroupToGrid(movingIds, targets, iconSlots, m);
      renderGhosts(previewSlots, movingIds);
    });

    const endDrag = (e: PointerEvent) => {
      if (e.pointerId !== ptr) return;
      ptr = null;
      const committed = dragging ? previewSlots : null;
      dragging = false;
      clearDrag();
      movingIds = [];
      previewSlots = null;
      if (committed) {
        iconSlots = committed;
        applyIconLayout(false);
        storageSet('winpel.iconSlots', JSON.stringify(iconSlots));
        window.setTimeout(() => { suppressClick = false; }, 0);
      }
    };
    btn.addEventListener('pointerup', endDrag);
    btn.addEventListener('lostpointercapture', endDrag);
    iconGrid.append(btn);
  }

  // Rubberband multi-select
  let rbPtr: number | null = null;
  let rbX = 0;
  let rbY = 0;
  let rbActive = false;
  let rbBase = new Set<string>();
  let rbRect: DOMRect | null = null;

  workArea.addEventListener('pointerdown', (e) => {
    const isBlank = e.target === wm.layer || e.target === workArea || e.target === iconGrid;
    if (!isBlank) return;
    wm.blurAll();
    closeAllFlyouts();
    if (e.button !== 0 || rbPtr !== null) return;
    rbPtr = e.pointerId;
    rbRect = workArea.getBoundingClientRect();
    rbX = e.clientX - rbRect.left;
    rbY = e.clientY - rbRect.top;
    rbActive = false;
    rbBase = e.ctrlKey ? new Set(selectedIds) : new Set();
    if (!e.ctrlKey) {
      selectedIds.clear();
      syncSelection();
    }
    workArea.setPointerCapture(e.pointerId);
  });

  workArea.addEventListener('pointermove', (e) => {
    if (e.pointerId !== rbPtr || !rbRect || !workArea.hasPointerCapture(e.pointerId)) return;
    const cx = e.clientX - rbRect.left;
    const cy = e.clientY - rbRect.top;
    if (!rbActive) {
      if (Math.hypot(cx - rbX, cy - rbY) < 4) return;
      rbActive = true;
      rubberband.hidden = false;
    }
    const box = normalizeSelectionBox(rbX, rbY, cx, cy, rbRect.width, rbRect.height);
    rubberband.style.left = `${box.x}px`;
    rubberband.style.top = `${box.y}px`;
    rubberband.style.width = `${box.w}px`;
    rubberband.style.height = `${box.h}px`;

    const m = currentGrid();
    selectedIds.clear();
    for (const id of rbBase) selectedIds.add(id);
    for (const id of allDesktopIds) {
      const pos = iconPositions[id];
      if (!pos) continue;
      const ib: Box = { x: pos.x, y: pos.y, w: m.iconW, h: m.iconH };
      if (boxesIntersect(box, ib)) selectedIds.add(id);
    }
    syncSelection();
  });

  const endRb = (e: PointerEvent) => {
    if (e.pointerId !== rbPtr) return;
    rbPtr = null;
    rbActive = false;
    rbRect = null;
    rubberband.hidden = true;
  };
  workArea.addEventListener('pointerup', endRb);
  workArea.addEventListener('lostpointercapture', endRb);

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => applyIconLayout(false));
    ro.observe(workArea);
    cleanups.push(() => ro.disconnect());
  } else {
    const onResize = () => applyIconLayout(false);
    window.addEventListener('resize', onResize);
    cleanups.push(() => window.removeEventListener('resize', onResize));
  }

  // Lock screen
  const lockScreen = buildWin11LockScreen(() => {
    lockScreen.hidden = true;
  });
  const showLockScreen = () => {
    closeAllFlyouts();
    lockScreen.updateTime();
    lockScreen.hidden = false;
    lockScreen.focusSignIn();
  };

  // Start Menu
  const startMenu = buildStartMenu(fs, wm, session, () => closeAllFlyouts(), showLockScreen);

  // Quick Settings flyout
  const quickSettings = buildQuickSettings(() => {
    closeAllFlyouts();
    wm.open('settings', 'personalization');
  });

  // Calendar / Notification Center flyout
  const calendarFlyout = buildCalendarFlyout();

  // Desktop context menu
  const ctxMenu = h('div', { class: 'w11-flyout w11-ctx-menu', role: 'menu', hidden: true });
  const ctxItem = (label: string, fn: () => void, icon = '', checked = false) =>
    h(
      'button',
      {
        class: 'w11-menu-item',
        role: 'menuitem',
        type: 'button',
        onclick: () => {
          closeAllFlyouts();
          fn();
        },
      },
      h('span', { class: 'w11-menu-ico', html: checked ? winIcons.check : icon }),
      h('span', {}, label),
    );

  const renderCtxMenu = () => {
    const curSize = winPelSettings.get().iconSize;
    ctxMenu.replaceChildren(
      ctxItem('View: Large icons', () => winPelSettings.update({ iconSize: 'large' }), '', curSize === 'large'),
      ctxItem('View: Medium icons', () => winPelSettings.update({ iconSize: 'standard' }), '', curSize === 'standard'),
      ctxItem('View: Small icons', () => winPelSettings.update({ iconSize: 'small' }), '', curSize === 'small'),
      ctxItem('Arrange icons', () => {
        applyIconLayout(true);
        storageSet('winpel.iconSlots', JSON.stringify(iconSlots));
      }),
      ctxItem('Refresh', () => {
        iconGrid.classList.remove('refreshing');
        void iconGrid.offsetWidth;
        iconGrid.classList.add('refreshing');
      }, winIcons.refresh),
      h('div', { class: 'w11-menu-sep' }),
      ctxItem('Open in Terminal', () => wm.open('terminal'), winIcons.terminal),
      h('div', { class: 'w11-menu-sep' }),
      ctxItem('Display settings', () => wm.open('settings', 'system'), winIcons.settings),
      ctxItem('Personalize', () => wm.open('settings', 'personalization'), winIcons.sun),
    );
  };

  workArea.addEventListener('contextmenu', (e) => {
    if (e.target !== wm.layer && e.target !== workArea && e.target !== iconGrid) return;
    e.preventDefault();
    closeAllFlyouts();
    renderCtxMenu();
    ctxMenu.hidden = false;
    ctxMenu.style.left = `${Math.min(e.clientX, window.innerWidth - 230)}px`;
    ctxMenu.style.top = `${Math.min(e.clientY, window.innerHeight - 330)}px`;
  });

  // Taskbar jump list menu
  const jumpMenu = h('div', { class: 'w11-flyout w11-ctx-menu', role: 'menu', hidden: true });
  const appIds = winPelApps.filter((a) => !a.hidden).map((a) => a.id);
  let pinnedOrder = parseAppOrder(storageGet('winpel.taskbarOrder'), DEFAULT_PINNED).filter((id) => appIds.includes(id));

  const openJumpList = (app: AppDefinition, anchor: HTMLElement) => {
    closeAllFlyouts();
    const isPinned = pinnedOrder.includes(app.id);
    const wins = wm.windowsOf(app.id);
    const item = (label: string, fn: () => void) =>
      h('button', { class: 'w11-menu-item', role: 'menuitem', type: 'button', onclick: () => { closeAllFlyouts(); fn(); } }, label);

    jumpMenu.replaceChildren(
      item(app.multi && wins.length ? 'New window' : 'Open', () => wm.open(app.id)),
      item(isPinned ? 'Unpin from taskbar' : 'Pin to taskbar', () => {
        pinnedOrder = isPinned ? pinnedOrder.filter((id) => id !== app.id) : [...pinnedOrder, app.id];
        storageSet('winpel.taskbarOrder', JSON.stringify(pinnedOrder));
        renderTaskbarApps();
      }),
      ...(wins.length
        ? [
            h('div', { class: 'w11-menu-sep' }),
            item(wins.length > 1 ? `Close all windows` : 'Close window', () => {
              for (const w of [...wins]) wm.close(w.id);
            }),
          ]
        : []),
    );
    const r = anchor.getBoundingClientRect();
    jumpMenu.hidden = false;
    jumpMenu.style.left = `${Math.max(8, Math.min(r.left - 30, window.innerWidth - 210))}px`;
    jumpMenu.style.top = `${Math.max(12, r.top - (wins.length ? 120 : 84))}px`;
  };

  // Taskbar construction
  const startBtn = h('button', {
    class: 'w11-tb-btn w11-start-btn',
    type: 'button',
    title: 'Start',
    'aria-label': 'Start',
    'aria-haspopup': 'dialog',
    html: winIcons.start,
    onclick: (e: Event) => {
      e.stopPropagation();
      const show = startMenu.hidden;
      closeAllFlyouts();
      if (show) {
        startMenu.open();
        startBtn.classList.add('active');
      }
    },
  });

  const searchPill = h(
    'button',
    {
      class: 'w11-tb-search',
      type: 'button',
      'aria-label': 'Search',
      onclick: (e: Event) => {
        e.stopPropagation();
        closeAllFlyouts();
        startMenu.open(true);
        startBtn.classList.add('active');
      },
    },
    h('span', { class: 'w11-tb-search-ico', html: winIcons.search }),
    h('span', { class: 'w11-tb-search-txt' }, 'Search'),
  );

  const tbAppsWrap = h('div', { class: 'w11-tb-apps' });
  const tbCenter = h('div', { class: 'w11-tb-center' }, startBtn, searchPill, tbAppsWrap);

  const renderTaskbarApps = () => {
    const runningExtra = wm.appList
      .filter((a) => !a.hidden && wm.windowsOf(a.id).length && !pinnedOrder.includes(a.id))
      .map((a) => a.id);
    const ids = [...pinnedOrder, ...runningExtra];
    const buttons: HTMLButtonElement[] = [];
    for (const id of ids) {
      const app = wm.getApp(id);
      if (!app) continue;
      const count = wm.windowsOf(id).length;
      const focused = wm.activeApp?.id === id;
      const btn = h(
        'button',
        {
          class: `w11-tb-btn ${count ? 'running' : ''} ${focused ? 'active' : ''}`.trim(),
          type: 'button',
          title: app.name,
          'aria-label': app.name,
          onclick: () => {
            closeAllFlyouts();
            wm.activateApp(id);
          },
          oncontextmenu: (e: Event) => {
            e.preventDefault();
            e.stopPropagation();
            openJumpList(app, btn);
          },
        },
        h('span', { class: 'w11-tb-ico', html: app.icon }),
        h('span', { class: 'w11-tb-pill', 'aria-hidden': 'true' }),
        h('span', { class: 'w11-tb-tip', 'aria-hidden': 'true' }, app.name),
      );
      buttons.push(btn);
    }
    tbAppsWrap.replaceChildren(...buttons);
  };
  cleanups.push(wm.onChange(() => renderTaskbarApps()));

  // Right System Tray
  const qsBtn = h(
    'button',
    {
      class: 'w11-tray-btn w11-tray-qs',
      type: 'button',
      title: 'Quick settings',
      'aria-label': 'Quick settings',
      'aria-haspopup': 'dialog',
      onclick: (e: Event) => {
        e.stopPropagation();
        const show = quickSettings.hidden;
        closeAllFlyouts();
        if (show) {
          quickSettings.sync(winPelSettings.get());
          quickSettings.hidden = false;
          qsBtn.classList.add('active');
        }
      },
    },
    h('span', { class: 'w11-tray-ico', html: winIcons.wifi }),
    h('span', { class: 'w11-tray-ico', html: winIcons.volume }),
    h('span', { class: 'w11-tray-ico', html: winIcons.battery }),
  );

  const timeEl = h('span', { class: 'w11-clock-time' });
  const dateEl = h('span', { class: 'w11-clock-date' });
  const updateClock = () => {
    const d = new Date();
    timeEl.textContent = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    dateEl.textContent = d.toLocaleDateString(undefined, { month: 'numeric', day: 'numeric', year: 'numeric' });
  };
  updateClock();
  const clockTimer = window.setInterval(updateClock, 10_000);
  cleanups.push(() => clearInterval(clockTimer));

  const clockBtn = h(
    'button',
    {
      class: 'w11-tray-btn w11-tray-clock',
      type: 'button',
      title: 'Notification Center & Calendar',
      'aria-label': 'Clock and calendar',
      'aria-haspopup': 'dialog',
      onclick: (e: Event) => {
        e.stopPropagation();
        const show = calendarFlyout.hidden;
        closeAllFlyouts();
        if (show) {
          calendarFlyout.render();
          calendarFlyout.hidden = false;
          clockBtn.classList.add('active');
        }
      },
    },
    timeEl,
    dateEl,
  );

  let minimizedBatch: string[] = [];
  const showDesktopBtn = h('button', {
    class: 'w11-show-desktop',
    type: 'button',
    title: 'Show desktop',
    'aria-label': 'Show desktop',
    onclick: () => {
      closeAllFlyouts();
      const visible = wm.windowList.filter((w) => !w.minimized);
      if (visible.length) {
        minimizedBatch = visible.map((w) => w.id);
        for (const id of minimizedBatch) wm.minimize(id);
      } else if (minimizedBatch.length) {
        for (const id of minimizedBatch) wm.restore(id);
        minimizedBatch = [];
      }
    },
  });

  const tray = h(
    'div',
    { class: 'w11-tb-tray' },
    h('span', { class: 'w11-tray-lang', title: 'English (US)' }, 'ENG'),
    qsBtn,
    clockBtn,
    showDesktopBtn,
  );

  const taskbar = h('footer', { class: 'w11-taskbar', 'aria-label': 'Taskbar' }, tbCenter, tray);

  function closeAllFlyouts() {
    startMenu.close();
    quickSettings.hidden = true;
    calendarFlyout.hidden = true;
    ctxMenu.hidden = true;
    jumpMenu.hidden = true;
    startBtn.classList.remove('active');
    qsBtn.classList.remove('active');
    clockBtn.classList.remove('active');
  }

  const onDocClick = (e: Event) => {
    const t = e.target;
    if (!(t instanceof Element)) return;
    if (
      t.closest('.w11-start-menu') ||
      t.closest('.w11-qs-flyout') ||
      t.closest('.w11-cal-flyout') ||
      t.closest('.w11-ctx-menu') ||
      t.closest('.w11-taskbar')
    ) {
      return;
    }
    closeAllFlyouts();
  };
  const onDocKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') closeAllFlyouts();
  };
  document.addEventListener('pointerdown', onDocClick);
  document.addEventListener('keydown', onDocKey);
  cleanups.push(() => {
    document.removeEventListener('pointerdown', onDocClick);
    document.removeEventListener('keydown', onDocKey);
  });

  // Settings binding
  const applySettings = (s: WinPelSettings) => {
    root.dataset.theme = s.theme;
    root.classList.toggle('tb-left', s.taskbarAlign === 'left');

    const accent = WIN11_ACCENTS.find((a) => a.id === s.accent) ?? WIN11_ACCENTS[0];
    root.style.setProperty('--w11-accent', s.theme === 'dark' ? accent.dark : accent.light);
    root.style.setProperty('--w11-accent-hover', s.theme === 'dark' ? accent.darkHover : accent.lightHover);

    root.classList.remove('win11-wp-image', 'win11-wp-glow', 'win11-wp-sunrise', 'win11-wp-motion');
    const wp = WIN11_WALLPAPERS.find((w) => w.id === s.wallpaper) ?? WIN11_WALLPAPERS[0];
    root.classList.add('win11-wp-image');
    root.style.setProperty('--w11-wp-img', `url("${wp.imageUrl}"), ${wp.preview}`);

    // Apply brightness dim & night light warm tint
    const dim = Math.max(0, (100 - s.brightness) / 100) * 0.65;
    displayFilter.style.backgroundColor = s.nightLight
      ? `rgba(255, 165, 65, ${0.14 + dim * 0.15})`
      : `rgba(0, 0, 0, ${dim})`;
    displayFilter.style.filter = s.nightLight && dim > 0 ? `brightness(${s.brightness}%)` : '';
    if (s.nightLight) {
      root.style.setProperty('--w11-dim-opacity', String(dim));
    }

    quickSettings.sync(s);
    applyIconLayout(false);
  };

  root.append(workArea, startMenu, quickSettings, calendarFlyout, ctxMenu, jumpMenu, taskbar, lockScreen, displayFilter);
  applySettings(winPelSettings.get());
  cleanups.push(winPelSettings.subscribe(applySettings));
  renderTaskbarApps();

  return {
    el: root,
    wm,
    destroy() {
      wm.closeAll();
      cleanups.forEach((fn) => fn());
    },
  };
}

interface StartMenuEl extends HTMLElement {
  open(focusSearch?: boolean): void;
  close(): void;
}

function buildStartMenu(
  fs: VFS,
  wm: WindowManager,
  session: SessionActions,
  closeFlyouts: () => void,
  onLock: () => void,
): StartMenuEl {
  let showAll = false;
  const searchInput = h('input', {
    class: 'w11-start-search',
    type: 'search',
    placeholder: 'Search for apps, projects, and files',
    'aria-label': 'Search Start menu',
  });
  const mainArea = h('div', { class: 'w11-start-body' });
  const userMenu = h('div', { class: 'w11-flyout w11-start-pop left', role: 'menu', hidden: true });
  const powerMenu = h('div', { class: 'w11-flyout w11-start-pop right', role: 'menu', hidden: true });

  const hideSubMenus = () => {
    userMenu.hidden = true;
    powerMenu.hidden = true;
  };

  const launch = (id: string, arg?: string) => {
    closeFlyouts();
    wm.open(id, arg);
  };

  const recommendedItems = [
    { title: 'resume.pdf', sub: 'Documents · PDF', icon: winIcons.pdf, run: () => launch('resume') },
    { title: 'EnerTrack', sub: 'IoT + LSTM Anomaly AI', icon: winIcons.projects, run: () => launch('notepad', `${HOME}/Projects/enertrack.md`) },
    { title: 'HR Management System', sub: 'Multi-tenant HRIS', icon: winIcons.markdownFile, run: () => launch('notepad', `${HOME}/Projects/hr-management-system.md`) },
    { title: profile.fullName, sub: profile.title, icon: winIcons.about, run: () => launch('about') },
    { title: 'experience.txt', sub: 'Career & Education', icon: winIcons.textFile, run: () => launch('notepad', `${HOME}/experience.txt`) },
    { title: 'Windows PowerShell', sub: 'Command line', icon: winIcons.terminal, run: () => launch('terminal') },
  ];

  const homeFiles = fs.list(HOME).filter((n) => n.type === 'file').map((n) => ({
    label: n.name,
    path: `${HOME}/${n.name}`,
    icon: n.kind === 'markdown' ? winIcons.markdownFile : winIcons.textFile,
  }));

  const renderBody = () => {
    const q = searchInput.value.trim().toLowerCase();
    if (q) {
      const appHits = winPelApps.filter((a) => a.name.toLowerCase().includes(q) || a.id.includes(q));
      const projHits = projects.filter((p) => p.name.toLowerCase().includes(q) || p.tagline.toLowerCase().includes(q));
      const fileHits = homeFiles.filter((f) => f.label.toLowerCase().includes(q));

      const rows: HTMLElement[] = [];
      for (const a of appHits) {
        rows.push(
          h('button', { class: 'w11-search-hit', type: 'button', onclick: () => launch(a.id) }, h('span', { class: 'w11-hit-ico', html: a.icon }), h('div', {}, h('strong', {}, a.name), h('small', { class: 'w11-muted' }, 'App'))),
        );
      }
      for (const p of projHits) {
        rows.push(
          h('button', { class: 'w11-search-hit', type: 'button', onclick: () => launch('notepad', `${HOME}/Projects/${p.slug}.md`) }, h('span', { class: 'w11-hit-ico', html: winIcons.projects }), h('div', {}, h('strong', {}, p.name), h('small', { class: 'w11-muted' }, `Project · ${p.year}`))),
        );
      }
      for (const f of fileHits) {
        rows.push(
          h('button', { class: 'w11-search-hit', type: 'button', onclick: () => launch('notepad', f.path) }, h('span', { class: 'w11-hit-ico', html: f.icon }), h('div', {}, h('strong', {}, f.label), h('small', { class: 'w11-muted' }, `C:\\Users\\Hedrick\\${f.label}`))),
        );
      }
      mainArea.replaceChildren(
        h('div', { class: 'w11-start-section-head' }, h('strong', {}, 'Best matches')),
        rows.length
          ? h('div', { class: 'w11-search-list scroll' }, ...rows)
          : h('p', { class: 'w11-muted w11-start-empty' }, `No results found for "${searchInput.value}".`),
      );
      return;
    }

    if (showAll) {
      const sorted = [...winPelApps].sort((a, b) => a.name.localeCompare(b.name));
      mainArea.replaceChildren(
        h(
          'div',
          { class: 'w11-start-section-head' },
          h('strong', {}, 'All apps'),
          h('button', { class: 'w11-start-pill-btn', type: 'button', onclick: () => { showAll = false; renderBody(); } }, '‹ Back'),
        ),
        h(
          'div',
          { class: 'w11-all-apps scroll' },
          ...sorted.map((a) =>
            h('button', { class: 'w11-all-app-row', type: 'button', onclick: () => launch(a.id) }, h('span', { class: 'w11-hit-ico', html: a.icon }), h('span', {}, a.name)),
          ),
        ),
      );
      return;
    }

    mainArea.replaceChildren(
      h(
        'div',
        { class: 'w11-start-section-head' },
        h('strong', {}, 'Pinned'),
        h('button', { class: 'w11-start-pill-btn', type: 'button', onclick: () => { showAll = true; renderBody(); } }, 'All ›'),
      ),
      h(
        'div',
        { class: 'w11-pinned-grid' },
        ...winPelApps.map((a) =>
          h(
            'button',
            { class: 'w11-pinned-item', type: 'button', onclick: () => launch(a.id) },
            h('span', { class: 'w11-pinned-ico', html: a.icon }),
            h('span', { class: 'w11-pinned-lbl' }, a.name),
          ),
        ),
      ),
      h('div', { class: 'w11-start-section-head' }, h('strong', {}, 'Recommended')),
      h(
        'div',
        { class: 'w11-rec-grid' },
        ...recommendedItems.map((r) =>
          h(
            'button',
            { class: 'w11-rec-item', type: 'button', onclick: r.run },
            h('span', { class: 'w11-hit-ico', html: r.icon }),
            h('div', {}, h('strong', {}, r.title), h('small', { class: 'w11-muted' }, r.sub)),
          ),
        ),
      ),
    );
  };

  searchInput.addEventListener('input', renderBody);

  userMenu.append(
    h('button', { class: 'w11-menu-item', role: 'menuitem', type: 'button', onclick: () => { hideSubMenus(); launch('about'); } }, h('span', { class: 'w11-menu-ico', html: winIcons.user }), 'About Me'),
    h('button', { class: 'w11-menu-item', role: 'menuitem', type: 'button', onclick: () => { hideSubMenus(); onLock(); } }, h('span', { class: 'w11-menu-ico', html: winIcons.lock }), 'Lock'),
  );

  powerMenu.append(
    h('button', { class: 'w11-menu-item', role: 'menuitem', type: 'button', onclick: () => { hideSubMenus(); onLock(); } }, h('span', { class: 'w11-menu-ico', html: winIcons.lock }), 'Lock'),
    h('button', { class: 'w11-menu-item', role: 'menuitem', type: 'button', onclick: () => { hideSubMenus(); closeFlyouts(); session.shutdown(); } }, h('span', { class: 'w11-menu-ico', html: winIcons.power }), 'Shut down'),
    h('button', { class: 'w11-menu-item', role: 'menuitem', type: 'button', onclick: () => { hideSubMenus(); closeFlyouts(); session.reboot(); } }, h('span', { class: 'w11-menu-ico', html: winIcons.restart }), 'Restart'),
  );

  const el = Object.assign(
    h(
      'div',
      { class: 'w11-flyout w11-start-menu', role: 'dialog', 'aria-label': 'Start menu', hidden: true },
      h(
        'div',
        { class: 'w11-start-top' },
        h('label', { class: 'w11-start-search-wrap' }, h('span', { class: 'w11-search-lens', html: winIcons.search }), searchInput),
        mainArea,
      ),
      h(
        'div',
        { class: 'w11-start-footer' },
        h(
          'button',
          {
            class: 'w11-start-user',
            type: 'button',
            onclick: (e: Event) => {
              e.stopPropagation();
              const show = userMenu.hidden;
              hideSubMenus();
              userMenu.hidden = !show;
            },
          },
          h('span', { class: 'w11-user-avatar' }, profile.avatarInitials),
          h('span', {}, profile.fullName),
        ),
        h(
          'button',
          {
            class: 'w11-start-power',
            type: 'button',
            title: 'Power',
            'aria-label': 'Power',
            html: winIcons.power,
            onclick: (e: Event) => {
              e.stopPropagation();
              const show = powerMenu.hidden;
              hideSubMenus();
              powerMenu.hidden = !show;
            },
          },
        ),
        userMenu,
        powerMenu,
      ),
    ),
    {
      open(focusSearch = false) {
        showAll = false;
        searchInput.value = '';
        hideSubMenus();
        renderBody();
        el.hidden = false;
        if (focusSearch) setTimeout(() => searchInput.focus(), 40);
      },
      close() {
        hideSubMenus();
        el.hidden = true;
      },
    },
  );

  el.addEventListener('click', (e) => {
    const t = e.target;
    if (t instanceof Element && !t.closest('.w11-start-pop') && !t.closest('.w11-start-user') && !t.closest('.w11-start-power')) {
      hideSubMenus();
    }
  });

  renderBody();
  return el;
}

interface QuickSettingsEl extends HTMLElement {
  sync(s: WinPelSettings): void;
}

function buildQuickSettings(openSettings: () => void): QuickSettingsEl {
  const tile = (icon: string, label: string, onClick: () => void) => {
    const btn = h(
      'button',
      { class: 'w11-qs-tile', type: 'button', onclick: onClick },
      h('span', { class: 'w11-qs-tile-btn', html: icon }),
      h('span', { class: 'w11-qs-tile-lbl' }, label),
    );
    return btn;
  };

  const wifiTile = tile(winIcons.wifi, 'Wi-Fi', () => winPelSettings.update({ wifi: !winPelSettings.get().wifi }));
  const btTile = tile(winIcons.bluetooth, 'Bluetooth', () => winPelSettings.update({ bluetooth: !winPelSettings.get().bluetooth }));
  const themeTile = tile(winIcons.moon, 'Dark mode', () => winPelSettings.setTheme(winPelSettings.get().theme === 'dark' ? 'light' : 'dark'));
  const saverTile = tile(winIcons.batterySaver, 'Battery saver', () => winPelSettings.update({ batterySaver: !winPelSettings.get().batterySaver }));
  const nightTile = tile(winIcons.sun, 'Night light', () => winPelSettings.update({ nightLight: !winPelSettings.get().nightLight }));
  const accessTile = tile(winIcons.accessibility, 'Accessibility', () => openSettings());

  const brightSlider = h('input', { class: 'w11-slider', type: 'range', min: '35', max: '100', 'aria-label': 'Brightness' });
  brightSlider.addEventListener('input', () => winPelSettings.update({ brightness: Number(brightSlider.value) }));

  const volSlider = h('input', { class: 'w11-slider', type: 'range', min: '0', max: '100', 'aria-label': 'Volume' });
  volSlider.addEventListener('input', () => winPelSettings.update({ volume: Number(volSlider.value) }));

  const el = Object.assign(
    h(
      'div',
      { class: 'w11-flyout w11-qs-flyout', role: 'dialog', 'aria-label': 'Quick settings', hidden: true },
      h('div', { class: 'w11-qs-grid' }, wifiTile, btTile, themeTile, saverTile, nightTile, accessTile),
      h(
        'div',
        { class: 'w11-qs-sliders' },
        h('div', { class: 'w11-qs-slider-row' }, h('span', { class: 'w11-qs-s-ico', html: winIcons.sun }), brightSlider),
        h('div', { class: 'w11-qs-slider-row' }, h('span', { class: 'w11-qs-s-ico', html: winIcons.volume }), volSlider),
      ),
      h(
        'div',
        { class: 'w11-qs-footer' },
        h('span', { class: 'w11-qs-bat' }, h('span', { class: 'w11-tray-ico', html: winIcons.battery }), '98%'),
        h('button', { class: 'w11-icon-btn', type: 'button', title: 'All settings', 'aria-label': 'Open settings', html: winIcons.settings, onclick: openSettings }),
      ),
    ),
    {
      sync(s: WinPelSettings) {
        wifiTile.classList.toggle('on', s.wifi);
        btTile.classList.toggle('on', s.bluetooth);
        themeTile.classList.toggle('on', s.theme === 'dark');
        saverTile.classList.toggle('on', s.batterySaver);
        nightTile.classList.toggle('on', s.nightLight);
        brightSlider.value = String(s.brightness);
        volSlider.value = String(s.volume);
      },
    },
  );
  el.sync(winPelSettings.get());
  return el;
}

interface CalendarFlyoutEl extends HTMLElement {
  render(): void;
}

function buildCalendarFlyout(): CalendarFlyoutEl {
  let cursor = new Date();
  const titleEl = h('div', { class: 'w11-cal-title' });
  const gridEl = h('div', { class: 'w11-cal-grid' });

  const render = () => {
    const now = new Date();
    const y = cursor.getFullYear();
    const m = cursor.getMonth();
    titleEl.textContent = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });
    const dows = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map((d) => h('span', { class: 'w11-cal-dow' }, d));
    const first = new Date(y, m, 1).getDay();
    const days = new Date(y, m + 1, 0).getDate();
    const prevDays = new Date(y, m, 0).getDate();
    const cells: HTMLElement[] = [...dows];
    for (let i = first - 1; i >= 0; i--) cells.push(h('span', { class: 'w11-cal-day muted' }, String(prevDays - i)));
    for (let d = 1; d <= days; d++) {
      const today = d === now.getDate() && m === now.getMonth() && y === now.getFullYear();
      cells.push(h('span', { class: `w11-cal-day ${today ? 'today' : ''}` }, String(d)));
    }
    const rem = (7 - ((first + days) % 7)) % 7;
    for (let d = 1; d <= rem; d++) cells.push(h('span', { class: 'w11-cal-day muted' }, String(d)));
    gridEl.replaceChildren(...cells);
  };

  const el = Object.assign(
    h(
      'div',
      { class: 'w11-flyout w11-cal-flyout', role: 'dialog', 'aria-label': 'Notifications and calendar', hidden: true },
      h(
        'div',
        { class: 'w11-notif-card' },
        h('div', { class: 'w11-notif-head' }, h('strong', {}, 'Notifications'), h('span', { class: 'w11-muted small' }, 'Dual-Boot')),
        h('p', { class: 'w11-muted small' }, `Running WinPel 11 Pro (24H2). Restart anytime to boot ${os.name} (Linux).`),
      ),
      h(
        'div',
        { class: 'w11-cal-card' },
        h(
          'div',
          { class: 'w11-cal-head' },
          titleEl,
          h(
            'div',
            { class: 'w11-cal-nav' },
            h('button', { class: 'w11-icon-btn', type: 'button', 'aria-label': 'Previous month', html: winIcons.up, onclick: () => { cursor = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1); render(); } }),
            h('button', { class: 'w11-icon-btn', type: 'button', 'aria-label': 'Next month', onclick: () => { cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1); render(); } }, '▾'),
          ),
        ),
        gridEl,
      ),
    ),
    { render },
  );
  render();
  return el;
}

interface Win11LockScreenEl extends HTMLElement {
  updateTime(): void;
  focusSignIn(): void;
}

function buildWin11LockScreen(onUnlock: () => void): Win11LockScreenEl {
  const timeEl = h('div', { class: 'w11-lock-time' });
  const dateEl = h('div', { class: 'w11-lock-date' });
  const signInBtn = h('button', { class: 'w11-btn primary w11-lock-btn', type: 'button', onclick: onUnlock }, 'Sign in');

  const updateTime = () => {
    const d = new Date();
    timeEl.textContent = d.toLocaleTimeString(undefined, { hour: 'numeric', minute: '2-digit' });
    dateEl.textContent = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  };
  updateTime();

  const el = Object.assign(
    h(
      'div',
      { class: 'w11-lock-screen', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Lock screen', hidden: true },
      h('div', { class: 'w11-lock-clock' }, timeEl, dateEl),
      h(
        'div',
        { class: 'w11-lock-user' },
        h('div', { class: 'w11-lock-avatar' }, profile.avatarInitials),
        h('strong', {}, profile.fullName),
        signInBtn,
      ),
    ),
    {
      updateTime,
      focusSignIn: () => setTimeout(() => signInBtn.focus(), 40),
    },
  );
  el.addEventListener('click', (e) => {
    if (e.target === el) onUnlock();
  });
  el.addEventListener('keydown', (e) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      onUnlock();
    }
  });
  return el;
}
