import { os, profile } from '../content/profile';
import { HOME, type VFS } from '../fs/vfs';
import { h, isMobile, storageGet, storageSet } from '../utils/dom';
import { icons } from './icons';
import {
  boxesIntersect,
  defaultGridSlots,
  fitSlotsToBounds,
  gridDimensions,
  moveOrderItem,
  normalizeSelectionBox,
  parseAppOrder,
  parseGridSlots,
  slotToPoint,
  snapGroupToGrid,
  type Box,
  type GridSlot,
  type Point,
} from './layout';
import {
  ACCENT_COLORS,
  ICON_SIZE_METRICS,
  WALLPAPERS,
  settingsStore,
  type DesktopSettings,
} from './settings';
import { WindowManager, type AppDefinition, type SessionActions } from './windowManager';

const PINNED = ['files', 'terminal', 'about', 'projects', 'resume', 'contact', 'settings'];
const DRAG_THRESHOLD = 5;

interface DesktopIcon {
  id: string;
  label: string;
  icon: string;
  open: () => void;
}

export interface Desktop {
  el: HTMLElement;
  wm: WindowManager;
  destroy(): void;
}

export function createDesktop(fs: VFS, session: SessionActions, apps: AppDefinition[]): Desktop {
  const wm = new WindowManager(fs, session);
  wm.register(...apps);
  const cleanups: (() => void)[] = [];

  const root = h('div', { class: 'desktop' });

  const liveRegion = h('div', { class: 'visually-hidden', 'aria-live': 'polite', 'aria-atomic': 'true' });
  let liveTimer = 0;
  const announce = (msg: string) => {
    window.clearTimeout(liveTimer);
    liveRegion.textContent = '';
    liveTimer = window.setTimeout(() => {
      liveRegion.textContent = msg;
    }, 50);
  };
  cleanups.push(() => window.clearTimeout(liveTimer));

  const clock = h('button', {
    class: 'topbar-clock',
    type: 'button',
    'aria-haspopup': 'dialog',
    'aria-label': 'Calendar and notifications',
  });
  const tick = () => {
    const d = new Date();
    clock.textContent = `${d.toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric' })}  ${d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' })}`;
  };
  tick();
  const clockTimer = window.setInterval(tick, 10_000);
  cleanups.push(() => clearInterval(clockTimer));

  const activeLabel = h('span', { class: 'topbar-app' });
  const activities = h('button', { class: 'topbar-activities', type: 'button', onclick: () => toggleGrid() }, 'Activities');

  const lockScreenOverlay = buildLockScreen(() => {
    lockScreenOverlay.hidden = true;
  });
  const showLockScreen = () => {
    closeMenus();
    toggleGrid(false);
    lockScreenOverlay.updateTime();
    lockScreenOverlay.hidden = false;
    lockScreenOverlay.focusUnlock();
  };

  const powerMenu = buildPowerMenu(session, () => closeMenus(), () => wm.open('settings'), showLockScreen);
  const calendarMenu = buildCalendarPopover(() => closeMenus());

  clock.addEventListener('click', (e) => {
    e.stopPropagation();
    const show = Boolean(calendarMenu.hidden);
    closeMenus();
    if (show) {
      calendarMenu.render();
      calendarMenu.hidden = false;
    }
  });

  const status = h(
    'button',
    {
      class: 'topbar-status',
      type: 'button',
      'aria-haspopup': 'menu',
      'aria-label': 'System menu',
      onclick: (e: Event) => {
        e.stopPropagation();
        togglePowerMenu();
      },
    },
    h('span', { html: icons.wifi }),
    h('span', { html: icons.volume }),
    h('span', { html: icons.battery }),
    h('span', { html: icons.power }),
  );
  const topbar = h(
    'header',
    { class: 'topbar' },
    h('div', { class: 'topbar-left' }, activities, activeLabel),
    clock,
    h('div', { class: 'topbar-right' }, status),
    powerMenu,
    calendarMenu,
  );

  const dockableIds = apps.filter((a) => !a.hidden).map((a) => a.id);
  let pinnedOrder = parseAppOrder(storageGet('pelos.dockOrder'), PINNED).filter((id) => dockableIds.includes(id));
  const dockApps = h('div', { class: 'dock-apps' });
  const showApps = h('button', {
    class: 'dock-item dock-show-apps',
    type: 'button',
    title: 'Show Applications',
    'aria-label': 'Show Applications',
    html: icons.apps,
    onclick: () => toggleGrid(),
  });
  const dock = h('nav', { class: 'dock', 'aria-label': 'Dock' }, dockApps, h('div', { class: 'dock-sep' }), showApps);
  const dockMenu = h('div', { class: 'popup-menu dock-menu', role: 'menu', hidden: true });

  const openDockMenu = (app: AppDefinition, anchor: HTMLElement) => {
    closeMenus();
    const isPinned = pinnedOrder.includes(app.id);
    const runningWins = wm.windowsOf(app.id);
    const item = (label: string, fn: () => void) =>
      h(
        'button',
        {
          class: 'menu-item',
          role: 'menuitem',
          type: 'button',
          onclick: () => {
            closeMenus();
            fn();
          },
        },
        label,
      );

    dockMenu.replaceChildren(
      item(app.multi && runningWins.length ? 'New Window' : 'Open', () => wm.open(app.id)),
      item(isPinned ? 'Unpin from Dock' : 'Pin to Dock', () => {
        if (isPinned) pinnedOrder = pinnedOrder.filter((x) => x !== app.id);
        else pinnedOrder = [...pinnedOrder, app.id];
        storageSet('pelos.dockOrder', JSON.stringify(pinnedOrder));
        renderDock();
      }),
      ...(runningWins.length
        ? [
          h('div', { class: 'menu-sep' }),
          item(`Quit ${app.name}`, () => {
            for (const w of [...runningWins]) wm.close(w.id);
          }),
        ]
        : []),
    );

    const rect = anchor.getBoundingClientRect();
    dockMenu.hidden = false;
    if (settingsStore.get().dockPosition === 'bottom' || isMobile()) {
      dockMenu.style.left = `${Math.min(rect.left, window.innerWidth - 220)}px`;
      dockMenu.style.top = `${Math.max(40, rect.top - 140)}px`;
    } else {
      dockMenu.style.left = `${rect.right + 8}px`;
      dockMenu.style.top = `${Math.min(rect.top, window.innerHeight - 180)}px`;
    }
  };

  const renderDock = (focusAppId?: string) => {
    const running = wm.appList.filter((a) => wm.windowsOf(a.id).length && !pinnedOrder.includes(a.id)).map((a) => a.id);
    const ids = [...pinnedOrder, ...running];
    dockApps.replaceChildren(
      ...ids.map((id) => {
        const app = wm.getApp(id)!;
        const count = wm.windowsOf(id).length;
        const pinnedIdx = pinnedOrder.indexOf(id);
        let suppressClick = false;

        const btn = h(
          'button',
          {
            class: `dock-item ${wm.activeApp?.id === id ? 'focused' : ''}`,
            type: 'button',
            'data-app-id': id,
            title: pinnedIdx !== -1 ? `${app.name} (drag or Alt+Arrow to reorder)` : app.name,
            'aria-label': pinnedIdx !== -1 ? `${app.name}. Use Alt plus Arrow keys to reorder in dock.` : app.name,
          },
          h('span', { class: 'dock-icon', html: app.icon }),
          h('span', { class: 'dock-dots' }, ...Array.from({ length: Math.min(count, 4) }, () => h('i'))),
          h('span', { class: 'dock-tooltip' }, app.name),
        );

        btn.addEventListener('click', (e) => {
          if (suppressClick) {
            suppressClick = false;
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }
          wm.activateApp(id);
        });

        btn.addEventListener('auxclick', (e) => {
          if (e.button === 1) {
            e.preventDefault();
            wm.open(id);
          }
        });

        btn.addEventListener('contextmenu', (e) => {
          e.preventDefault();
          e.stopPropagation();
          openDockMenu(app, btn);
        });

        if (pinnedIdx !== -1) {
          bindDockDrag(btn, app.name, pinnedIdx, () => {
            suppressClick = true;
            window.setTimeout(() => {
              suppressClick = false;
            }, 0);
          });

          btn.addEventListener('keydown', (e) => {
            if (!e.altKey) return;
            const horiz = settingsStore.get().dockPosition === 'bottom' || isMobile();
            const prevKey = horiz ? 'ArrowLeft' : 'ArrowUp';
            const nextKey = horiz ? 'ArrowRight' : 'ArrowDown';
            if (e.key !== prevKey && e.key !== nextKey) return;
            e.preventDefault();
            const delta = e.key === prevKey ? -1 : 1;
            const targetIdx = pinnedIdx + delta;
            if (targetIdx < 0 || targetIdx >= pinnedOrder.length) return;
            pinnedOrder = moveOrderItem(pinnedOrder, pinnedIdx, targetIdx);
            storageSet('pelos.dockOrder', JSON.stringify(pinnedOrder));
            renderDock(id);
            announce(`${app.name} moved to dock position ${targetIdx + 1}`);
          });
        }
        return btn;
      }),
    );

    if (focusAppId) {
      dockApps.querySelector<HTMLButtonElement>(`[data-app-id="${focusAppId}"]`)?.focus({ preventScroll: true });
    }

    const active = wm.activeApp;
    activeLabel.replaceChildren(...(active ? [h('span', { class: 'topbar-app-icon', html: active.icon }), active.name] : []));
  };

  function bindDockDrag(btn: HTMLButtonElement, appName: string, fromIdx: number, markDragged: () => void) {
    let activePointer: number | null = null;
    let startX = 0;
    let startY = 0;
    let dragging = false;
    let cancelled = false;
    let horizontal = false;
    let dropSlot = fromIdx;
    let pinnedRects: DOMRect[] = [];
    let containerRect: DOMRect | null = null;

    const clearVisuals = () => {
      btn.classList.remove('dragging');
      btn.style.translate = '';
      root.classList.remove('is-dragging');
      delete dockApps.dataset.drop;
      dockApps.style.removeProperty('--drop-pos');
    };

    const onEscape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && dragging) {
        ev.preventDefault();
        ev.stopPropagation();
        cancelled = true;
        const pid = activePointer;
        activePointer = null;
        clearVisuals();
        if (pid !== null && btn.hasPointerCapture(pid)) btn.releasePointerCapture(pid);
        window.removeEventListener('keydown', onEscape, true);
        announce(`${appName} reorder cancelled`);
      }
    };

    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || activePointer !== null) return;
      activePointer = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      dragging = false;
      cancelled = false;
      dropSlot = fromIdx;
      horizontal = settingsStore.get().dockPosition === 'bottom' || isMobile();
      btn.setPointerCapture(e.pointerId);
      window.addEventListener('keydown', onEscape, true);
    });

    btn.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activePointer || !btn.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragging) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        dragging = true;
        markDragged();
        closeMenus();
        containerRect = dockApps.getBoundingClientRect();
        pinnedRects = [...dockApps.querySelectorAll<HTMLElement>('.dock-item')]
          .slice(0, pinnedOrder.length)
          .map((el) => el.getBoundingClientRect());
        btn.classList.add('dragging');
        root.classList.add('is-dragging');
      }

      btn.style.translate = horizontal ? `${dx}px 0` : `0 ${dy}px`;
      if (!containerRect || !pinnedRects.length) return;

      const coord = horizontal ? e.clientX : e.clientY;
      let slot = pinnedRects.length;
      for (let i = 0; i < pinnedRects.length; i++) {
        const r = pinnedRects[i];
        const mid = horizontal ? r.left + r.width / 2 : r.top + r.height / 2;
        if (coord < mid) {
          slot = i;
          break;
        }
      }
      dropSlot = slot;

      if (slot === fromIdx || slot === fromIdx + 1) {
        delete dockApps.dataset.drop;
        dockApps.style.removeProperty('--drop-pos');
      } else {
        let markerCoord: number;
        if (slot === 0) {
          markerCoord = (horizontal ? pinnedRects[0].left : pinnedRects[0].top) - 3;
        } else if (slot >= pinnedRects.length) {
          const last = pinnedRects[pinnedRects.length - 1];
          markerCoord = (horizontal ? last.right : last.bottom) + 3;
        } else {
          const prev = pinnedRects[slot - 1];
          const next = pinnedRects[slot];
          markerCoord = horizontal ? (prev.right + next.left) / 2 : (prev.bottom + next.top) / 2;
        }
        const rel = markerCoord - (horizontal ? containerRect.left : containerRect.top);
        dockApps.dataset.drop = horizontal ? 'x' : 'y';
        dockApps.style.setProperty('--drop-pos', `${Math.round(rel)}px`);
      }
    });

    const finish = (e: PointerEvent) => {
      if (e.pointerId !== activePointer) return;
      activePointer = null;
      window.removeEventListener('keydown', onEscape, true);
      const wasDragging = dragging && !cancelled;
      dragging = false;
      clearVisuals();
      if (!wasDragging) return;

      const toIdx = dropSlot > fromIdx ? dropSlot - 1 : dropSlot;
      if (toIdx !== fromIdx) {
        const appId = pinnedOrder[fromIdx];
        pinnedOrder = moveOrderItem(pinnedOrder, fromIdx, toIdx);
        storageSet('pelos.dockOrder', JSON.stringify(pinnedOrder));
        renderDock(appId);
        announce(`${appName} moved to dock position ${toIdx + 1}`);
      }
    };

    btn.addEventListener('pointerup', finish);
    btn.addEventListener('lostpointercapture', finish);
  }

  cleanups.push(wm.onChange(() => renderDock()));

  const desktopIcons: DesktopIcon[] = [
    { id: 'home', label: profile.username, icon: icons.home, open: () => wm.open('files', HOME) },
    { id: 'about', label: 'About Me', icon: icons.about, open: () => wm.open('about') },
    { id: 'projects', label: 'Projects', icon: icons.projects, open: () => wm.open('projects') },
    { id: 'resume', label: 'Resume.pdf', icon: icons.resume, open: () => wm.open('resume') },
    { id: 'contact', label: 'Contact', icon: icons.contact, open: () => wm.open('contact') },
    { id: 'terminal', label: 'Terminal', icon: icons.terminal, open: () => wm.open('terminal') },
  ];
  const allDesktopIds = desktopIcons.map((d) => d.id);
  let iconSlots: Record<string, GridSlot> = parseGridSlots(storageGet('pelos.iconSlots'), allDesktopIds) ?? {};
  let iconPositions: Record<string, Point> = {};
  const selectedIds = new Set<string>();
  let layoutInitialized = false;

  const ghostLayer = h('div', { class: 'grid-ghosts', 'aria-hidden': 'true' });
  const rubberband = h('div', { class: 'rubberband', hidden: true });
  const iconGrid = h('div', { class: 'desktop-icons' });
  const iconButtons = new Map<string, HTMLButtonElement>();
  const workArea = h('main', { class: 'work-area' }, ghostLayer, iconGrid, rubberband, wm.layer);

  const visibleDesktopIds = () =>
    desktopIcons.filter((d) => d.id !== 'home' || settingsStore.get().showHome).map((d) => d.id);

  const syncSelectionUI = () => {
    for (const [id, btn] of iconButtons) {
      btn.classList.toggle('selected', selectedIds.has(id));
    }
  };

  const measureWorkArea = () => {
    const s = settingsStore.get();
    const dockOnLeft = s.dockPosition === 'left' && !isMobile();
    const dockSize = s.dockIconSize + 18;
    return {
      w: workArea.clientWidth || Math.max(320, window.innerWidth - (dockOnLeft ? dockSize : 0)),
      h: workArea.clientHeight || Math.max(320, window.innerHeight - (dockOnLeft ? 32 : 32 + dockSize)),
    };
  };

  const renderGridGhosts = (slots: Record<string, GridSlot>, ids: readonly string[], areaW: number, areaH: number) => {
    const preset = settingsStore.get().iconSize;
    ghostLayer.replaceChildren(
      ...ids.map((id) => {
        const pt = slotToPoint(slots[id], areaW, areaH, preset);
        return h('div', {
          class: 'grid-ghost',
          style: { left: `${pt.x}px`, top: `${pt.y}px` },
        });
      }),
    );
  };

  const applyIconLayout = (reset = false) => {
    const s = settingsStore.get();
    const { w, h: bh } = measureWorkArea();
    const { cols, rows } = gridDimensions(w, bh, s.iconSize);
    const visIds = visibleDesktopIds();

    if (reset || !layoutInitialized) {
      const defaults = defaultGridSlots(visIds, cols, rows, s.startCorner, isMobile());
      iconSlots = reset ? defaults : fitSlotsToBounds(visIds, { ...defaults, ...iconSlots }, cols, rows, s.startCorner, isMobile());
      layoutInitialized = true;
    } else {
      iconSlots = fitSlotsToBounds(visIds, iconSlots, cols, rows, s.startCorner, isMobile());
    }

    iconPositions = {};
    for (const di of desktopIcons) {
      const btn = iconButtons.get(di.id);
      if (!btn) continue;
      const visible = visIds.includes(di.id);
      btn.hidden = !visible;
      if (!visible) {
        selectedIds.delete(di.id);
        continue;
      }
      const slot = iconSlots[di.id] ?? { col: 0, row: 0 };
      const pos = slotToPoint(slot, w, bh, s.iconSize);
      iconPositions[di.id] = pos;
      btn.style.left = `${pos.x}px`;
      btn.style.top = `${pos.y}px`;
    }
    syncSelectionUI();
  };

  for (const di of desktopIcons) {
    let suppressClick = false;
    const btn = h(
      'button',
      {
        class: 'desktop-icon',
        type: 'button',
        'data-icon-id': di.id,
        'aria-label': `${di.label}. Double-click or press Enter to open, drag or use Alt plus Arrow keys to move in grid.`,
      },
      h('span', { class: 'desktop-icon-img', html: di.icon }),
      h('span', { class: 'desktop-icon-label' }, di.label),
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
        syncSelectionUI();
        return;
      }
      selectedIds.clear();
      selectedIds.add(di.id);
      syncSelectionUI();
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

      const s = settingsStore.get();
      const { w, h: bh } = measureWorkArea();
      const { metrics } = gridDimensions(w, bh, s.iconSize);
      const movingIds = selectedIds.has(di.id) ? [...selectedIds].filter((id) => !iconButtons.get(id)?.hidden) : [di.id];
      const targets: Record<string, Point> = {};
      for (const id of movingIds) {
        const cur = iconPositions[id] ?? { x: 14, y: 14 };
        targets[id] = { x: cur.x + delta[0] * metrics.cellX, y: cur.y + delta[1] * metrics.cellY };
      }
      iconSlots = snapGroupToGrid(movingIds, targets, iconSlots, w, bh, s.iconSize);
      applyIconLayout(false);
      storageSet('pelos.iconSlots', JSON.stringify(iconSlots));
      announce(movingIds.length > 1 ? `${movingIds.length} icons moved` : `${di.label} moved`);
    });

    let activePointer: number | null = null;
    let startX = 0;
    let startY = 0;
    let movingIds: string[] = [];
    let origins: Record<string, Point> = {};
    let dragging = false;
    let cancelled = false;
    let previewSlots: Record<string, GridSlot> | null = null;

    const clearDragVisuals = () => {
      for (const id of movingIds) {
        const el = iconButtons.get(id);
        if (el) {
          el.classList.remove('dragging');
          el.style.translate = '';
        }
      }
      ghostLayer.replaceChildren();
      root.classList.remove('is-dragging');
    };

    const onEscape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && dragging) {
        ev.preventDefault();
        ev.stopPropagation();
        cancelled = true;
        const pid = activePointer;
        activePointer = null;
        clearDragVisuals();
        if (pid !== null && btn.hasPointerCapture(pid)) btn.releasePointerCapture(pid);
        window.removeEventListener('keydown', onEscape, true);
        announce(`${di.label} move cancelled`);
      }
    };

    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || activePointer !== null) return;
      e.stopPropagation();
      if (!layoutInitialized) applyIconLayout();
      activePointer = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      dragging = false;
      cancelled = false;
      previewSlots = null;
      btn.setPointerCapture(e.pointerId);
      window.addEventListener('keydown', onEscape, true);
    });

    btn.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activePointer || !btn.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragging) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        dragging = true;
        suppressClick = true;
        closeMenus();
        if (!selectedIds.has(di.id)) {
          selectedIds.clear();
          selectedIds.add(di.id);
          syncSelectionUI();
        }
        movingIds = [...selectedIds].filter((id) => !iconButtons.get(id)?.hidden);
        if (!movingIds.length) movingIds = [di.id];
        origins = {};
        for (const id of movingIds) {
          origins[id] = { ...(iconPositions[id] ?? { x: 14, y: 14 }) };
          iconButtons.get(id)?.classList.add('dragging');
        }
        root.classList.add('is-dragging');
      }

      const s = settingsStore.get();
      const { w, h: bh } = measureWorkArea();
      const targets: Record<string, Point> = {};
      for (const id of movingIds) {
        const orig = origins[id];
        const el = iconButtons.get(id);
        if (!orig || !el) continue;
        targets[id] = { x: orig.x + dx, y: orig.y + dy };
        el.style.translate = `${dx}px ${dy}px`;
      }

      previewSlots = snapGroupToGrid(movingIds, targets, iconSlots, w, bh, s.iconSize);
      renderGridGhosts(previewSlots, movingIds, w, bh);
    });

    const endIconDrag = (e: PointerEvent) => {
      if (e.pointerId !== activePointer) return;
      activePointer = null;
      window.removeEventListener('keydown', onEscape, true);
      const wasDragging = dragging && !cancelled;
      dragging = false;
      const committed = previewSlots;
      const movedCount = movingIds.length;
      clearDragVisuals();
      movingIds = [];
      previewSlots = null;

      if (wasDragging && committed) {
        iconSlots = committed;
        applyIconLayout(false);
        storageSet('pelos.iconSlots', JSON.stringify(iconSlots));
        announce(movedCount > 1 ? `${movedCount} icons aligned to grid` : `${di.label} aligned to grid`);
        window.setTimeout(() => {
          suppressClick = false;
        }, 0);
      }
    };

    btn.addEventListener('pointerup', endIconDrag);
    btn.addEventListener('lostpointercapture', endIconDrag);
    iconGrid.append(btn);
  }

  let rbPointer: number | null = null;
  let rbStartX = 0;
  let rbStartY = 0;
  let rbActive = false;
  let rbBase = new Set<string>();
  let rbRect: DOMRect | null = null;

  workArea.addEventListener('pointerdown', (e) => {
    const isDesktopBlank = e.target === wm.layer || e.target === workArea || e.target === iconGrid;
    if (!isDesktopBlank) return;
    wm.blurAll();
    closeMenus();
    if (e.button !== 0 || rbPointer !== null) return;

    rbPointer = e.pointerId;
    rbRect = workArea.getBoundingClientRect();
    rbStartX = e.clientX - rbRect.left;
    rbStartY = e.clientY - rbRect.top;
    rbActive = false;
    rbBase = e.ctrlKey ? new Set(selectedIds) : new Set<string>();
    if (!e.ctrlKey) {
      selectedIds.clear();
      syncSelectionUI();
    }
    workArea.setPointerCapture(e.pointerId);
  });

  workArea.addEventListener('pointermove', (e) => {
    if (e.pointerId !== rbPointer || !rbRect || !workArea.hasPointerCapture(e.pointerId)) return;
    const curX = e.clientX - rbRect.left;
    const curY = e.clientY - rbRect.top;
    if (!rbActive) {
      if (Math.hypot(curX - rbStartX, curY - rbStartY) < 4) return;
      rbActive = true;
      rubberband.hidden = false;
    }

    const box = normalizeSelectionBox(rbStartX, rbStartY, curX, curY, rbRect.width, rbRect.height);
    rubberband.style.left = `${box.x}px`;
    rubberband.style.top = `${box.y}px`;
    rubberband.style.width = `${box.w}px`;
    rubberband.style.height = `${box.h}px`;

    const m = ICON_SIZE_METRICS[settingsStore.get().iconSize];
    selectedIds.clear();
    for (const id of rbBase) selectedIds.add(id);

    for (const id of visibleDesktopIds()) {
      const pos = iconPositions[id];
      if (!pos) continue;
      const iconBox: Box = { x: pos.x, y: pos.y, w: m.iconW, h: m.iconH };
      if (boxesIntersect(box, iconBox)) selectedIds.add(id);
    }
    syncSelectionUI();
  });

  const endRubberband = (e: PointerEvent) => {
    if (e.pointerId !== rbPointer) return;
    rbPointer = null;
    rbActive = false;
    rbRect = null;
    rubberband.hidden = true;
  };
  workArea.addEventListener('pointerup', endRubberband);
  workArea.addEventListener('lostpointercapture', endRubberband);

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => applyIconLayout(false));
    ro.observe(workArea);
    cleanups.push(() => ro.disconnect());
  } else {
    const onResize = () => applyIconLayout(false);
    window.addEventListener('resize', onResize);
    cleanups.push(() => window.removeEventListener('resize', onResize));
  }

  const ctxMenu = h('div', { class: 'popup-menu context-menu', role: 'menu', hidden: true });
  const menuItem = (label: string, fn: () => void) =>
    h(
      'button',
      {
        class: 'menu-item',
        role: 'menuitem',
        type: 'button',
        onclick: () => {
          closeMenus();
          fn();
        },
      },
      label,
    );
  ctxMenu.append(
    menuItem('Open in Terminal', () => wm.open('terminal')),
    menuItem('Show Desktop in Files', () => wm.open('files', `${HOME}/Desktop`)),
    h('div', { class: 'menu-sep' }),
    menuItem('Arrange Icons', () => {
      applyIconLayout(true);
      storageSet('pelos.iconSlots', JSON.stringify(iconSlots));
      announce('Desktop icons arranged');
    }),
    menuItem('Desktop Icons Settings…', () => wm.open('settings', 'ubuntu-desktop')),
    menuItem('Change Background…', () => wm.open('settings', 'appearance')),
    h('div', { class: 'menu-sep' }),
    menuItem(`About ${os.name}`, () => wm.open('about')),
  );
  workArea.addEventListener('contextmenu', (e) => {
    if (e.target !== wm.layer && e.target !== workArea && e.target !== iconGrid) return;
    e.preventDefault();
    closeMenus();
    ctxMenu.hidden = false;
    const { innerWidth: vw, innerHeight: vh } = window;
    ctxMenu.style.left = `${Math.min(e.clientX, vw - 240)}px`;
    ctxMenu.style.top = `${Math.min(e.clientY, vh - 260)}px`;
  });

  const visibleGridIds = wm.appList.filter((a) => !a.hidden).map((a) => a.id);
  let gridOrder = parseAppOrder(storageGet('pelos.gridOrder'), visibleGridIds);

  const search = h('input', {
    class: 'grid-search',
    type: 'search',
    placeholder: 'Type to search…',
    'aria-label': 'Search applications',
  });
  const gridList = h('div', { class: 'grid-apps' });
  const grid = h(
    'div',
    { class: 'app-grid', hidden: true, role: 'dialog', 'aria-label': 'Applications' },
    h('label', { class: 'grid-search-wrap' }, h('span', { html: icons.search }), search),
    gridList,
  );

  const renderGrid = (focusAppId?: string) => {
    const q = search.value.trim().toLowerCase();
    const orderedApps = gridOrder
      .map((id) => wm.getApp(id))
      .filter((a): a is AppDefinition => Boolean(a && !a.hidden && a.name.toLowerCase().includes(q)));
    const canReorder = q === '';

    gridList.replaceChildren(
      ...orderedApps.map((a, idx) => {
        let suppressClick = false;
        const btn = h(
          'button',
          {
            class: 'grid-app',
            type: 'button',
            'data-app-id': a.id,
            title: canReorder ? `${a.name} (drag or Alt+Arrow to reorder)` : a.name,
            'aria-label': canReorder ? `${a.name}. Use Alt plus Left or Right Arrow to reorder.` : a.name,
          },
          h('span', { class: 'grid-app-icon', html: a.icon }),
          h('span', { class: 'grid-app-name' }, a.name),
        );

        btn.addEventListener('click', (e) => {
          if (suppressClick) {
            suppressClick = false;
            e.preventDefault();
            e.stopImmediatePropagation();
            return;
          }
          toggleGrid(false);
          wm.open(a.id);
        });

        if (canReorder) {
          bindGridDrag(btn, a, idx, () => {
            suppressClick = true;
            window.setTimeout(() => {
              suppressClick = false;
            }, 0);
          });

          btn.addEventListener('keydown', (e) => {
            if (!e.altKey || (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight')) return;
            e.preventDefault();
            const targetIdx = idx + (e.key === 'ArrowLeft' ? -1 : 1);
            if (targetIdx < 0 || targetIdx >= gridOrder.length) return;
            gridOrder = moveOrderItem(gridOrder, idx, targetIdx);
            storageSet('pelos.gridOrder', JSON.stringify(gridOrder));
            renderGrid(a.id);
            announce(`${a.name} moved to position ${targetIdx + 1}`);
          });
        }
        return btn;
      }),
    );

    if (focusAppId) {
      gridList.querySelector<HTMLButtonElement>(`[data-app-id="${focusAppId}"]`)?.focus({ preventScroll: true });
    }
  };

  function bindGridDrag(btn: HTMLButtonElement, app: AppDefinition, fromIdx: number, markDragged: () => void) {
    let activePointer: number | null = null;
    let startX = 0;
    let startY = 0;
    let dragging = false;
    let cancelled = false;
    let targetIdx = fromIdx;
    let tileEls: HTMLElement[] = [];
    let tileRects: DOMRect[] = [];

    const clearVisuals = () => {
      btn.classList.remove('dragging');
      btn.style.translate = '';
      root.classList.remove('is-dragging');
      tileEls.forEach((el) => el.classList.remove('drop-target'));
    };

    const onEscape = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && dragging) {
        ev.preventDefault();
        ev.stopPropagation();
        cancelled = true;
        const pid = activePointer;
        activePointer = null;
        clearVisuals();
        if (pid !== null && btn.hasPointerCapture(pid)) btn.releasePointerCapture(pid);
        window.removeEventListener('keydown', onEscape, true);
        announce(`${app.name} reorder cancelled`);
      }
    };

    btn.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || activePointer !== null) return;
      activePointer = e.pointerId;
      startX = e.clientX;
      startY = e.clientY;
      dragging = false;
      cancelled = false;
      targetIdx = fromIdx;
      btn.setPointerCapture(e.pointerId);
      window.addEventListener('keydown', onEscape, true);
    });

    btn.addEventListener('pointermove', (e) => {
      if (e.pointerId !== activePointer || !btn.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - startX;
      const dy = e.clientY - startY;
      if (!dragging) {
        if (Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        dragging = true;
        markDragged();
        tileEls = [...gridList.querySelectorAll<HTMLElement>('.grid-app')];
        tileRects = tileEls.map((el) => el.getBoundingClientRect());
        btn.classList.add('dragging');
        root.classList.add('is-dragging');
      }

      btn.style.translate = `${dx}px ${dy}px`;

      let bestIdx = fromIdx;
      let bestDist = Infinity;
      for (let i = 0; i < tileRects.length; i++) {
        const r = tileRects[i];
        if (e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom) {
          bestIdx = i;
          bestDist = 0;
          break;
        }
        const cx = r.left + r.width / 2;
        const cy = r.top + r.height / 2;
        const d = Math.hypot(e.clientX - cx, e.clientY - cy);
        if (d < bestDist && d < Math.max(r.width, r.height)) {
          bestDist = d;
          bestIdx = i;
        }
      }
      targetIdx = bestIdx;
      tileEls.forEach((el, i) => el.classList.toggle('drop-target', i === targetIdx && targetIdx !== fromIdx));
    });

    const finish = (e: PointerEvent) => {
      if (e.pointerId !== activePointer) return;
      activePointer = null;
      window.removeEventListener('keydown', onEscape, true);
      const wasDragging = dragging && !cancelled;
      dragging = false;
      clearVisuals();
      if (wasDragging && targetIdx !== fromIdx) {
        gridOrder = moveOrderItem(gridOrder, fromIdx, targetIdx);
        storageSet('pelos.gridOrder', JSON.stringify(gridOrder));
        renderGrid(app.id);
        announce(`${app.name} moved to position ${targetIdx + 1}`);
      }
    };

    btn.addEventListener('pointerup', finish);
    btn.addEventListener('lostpointercapture', finish);
  }

  search.addEventListener('input', () => renderGrid());
  search.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') (gridList.querySelector('button') as HTMLButtonElement | null)?.click();
  });
  grid.addEventListener('click', (e) => {
    if (e.target === grid || e.target === gridList) toggleGrid(false);
  });

  function toggleGrid(force?: boolean) {
    const show = force ?? Boolean(grid.hidden);
    closeMenus();
    grid.hidden = !show;
    root.classList.toggle('grid-open', show);
    if (show) {
      search.value = '';
      renderGrid();
      setTimeout(() => search.focus(), 50);
    }
  }

  function togglePowerMenu() {
    const show = Boolean(powerMenu.hidden);
    closeMenus();
    powerMenu.hidden = !show;
  }

  function closeMenus() {
    ctxMenu.hidden = true;
    powerMenu.hidden = true;
    dockMenu.hidden = true;
    calendarMenu.hidden = true;
  }

  const onDocClick = (e: MouseEvent) => {
    if (!(e.target instanceof Element) || (!e.target.closest('.popup-menu') && !e.target.closest('.topbar-clock'))) {
      closeMenus();
    }
  };
  const onKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      closeMenus();
      toggleGrid(false);
      return;
    }

    if (!e.ctrlKey || !grid.hidden || !lockScreenOverlay.hidden) return;
    const active = document.activeElement;
    if (active instanceof Element && active.closest('.window, input, textarea, select')) return;

    if (e.key.toLowerCase() === 'a') {
      e.preventDefault();
      selectedIds.clear();
      for (const id of visibleDesktopIds()) selectedIds.add(id);
      syncSelectionUI();
      announce(`Selected all ${selectedIds.size} desktop icons`);
    } else if (e.key === '=' || e.key === '+') {
      e.preventDefault();
      const next = settingsStore.stepIconSize(1);
      announce(`Desktop icon size set to ${next}`);
    } else if (e.key === '-') {
      e.preventDefault();
      const next = settingsStore.stepIconSize(-1);
      announce(`Desktop icon size set to ${next}`);
    }
  };
  document.addEventListener('click', onDocClick);
  document.addEventListener('keydown', onKey);
  cleanups.push(() => {
    document.removeEventListener('click', onDocClick);
    document.removeEventListener('keydown', onKey);
  });

  let prevCorner = settingsStore.get().startCorner;
  const applySettings = (s: DesktopSettings) => {
    root.dataset.theme = s.style;

    const accent = ACCENT_COLORS.find((c) => c.id === s.accent) ?? ACCENT_COLORS[0];
    root.style.setProperty('--yaru-orange', accent.hex);
    root.style.setProperty('--yaru-orange-hover', accent.hover);
    document.documentElement.style.setProperty('--yaru-orange', accent.hex);
    document.documentElement.style.setProperty('--yaru-orange-hover', accent.hover);

    for (const wp of WALLPAPERS) {
      if (wp.cssClass) root.classList.remove(wp.cssClass);
    }
    root.classList.remove('wp-web');
    root.style.removeProperty('--wp-image');
    const wp = WALLPAPERS.find((w) => w.id === s.wallpaper) ?? WALLPAPERS[0];
    if (wp.kind === 'web' && wp.fullUrl) {
      root.classList.add('wp-web');
      root.style.setProperty('--wp-image', `url("${wp.fullUrl}"), ${wp.previewGradient}`);
    } else if (wp.cssClass) {
      root.classList.add(wp.cssClass);
    }

    const m = ICON_SIZE_METRICS[s.iconSize];
    iconGrid.style.setProperty('--icon-w', `${m.iconW}px`);
    iconGrid.style.setProperty('--icon-h', `${m.iconH}px`);
    iconGrid.style.setProperty('--icon-img', `${m.imgSize}px`);
    iconGrid.style.setProperty('--icon-font', `${m.fontSize}px`);

    root.classList.toggle('dock-bottom', s.dockPosition === 'bottom');
    dock.classList.toggle('dock-floating', !s.dockPanelMode);
    root.style.setProperty('--dock-icon-size', `${s.dockIconSize}px`);
    root.style.setProperty('--dock-w', `${s.dockIconSize + 18}px`);

    powerMenu.sync(s);

    const cornerChanged = s.startCorner !== prevCorner;
    prevCorner = s.startCorner;
    applyIconLayout(cornerChanged);
  };

  const toast = h(
    'div',
    { class: 'notification', role: 'status' },
    h('span', { class: 'notification-icon', html: icons.logo }),
    h(
      'div',
      {},
      h('strong', {}, `Welcome to ${os.name}!`),
      h(
        'p',
        {},
        isMobile()
          ? 'Tap an app to open it, or drag to arrange.'
          : 'Drag to multi-select icons, drag icons to snap to grid, or right-click for Settings.',
      ),
    ),
  );
  toast.addEventListener('click', () => toast.remove());
  setTimeout(() => toast.classList.add('hide'), 6500);
  setTimeout(() => toast.remove(), 7200);

  root.append(topbar, dock, workArea, grid, ctxMenu, dockMenu, toast, lockScreenOverlay, liveRegion);
  applySettings(settingsStore.get());
  cleanups.push(settingsStore.subscribe(applySettings));
  renderDock();

  return {
    el: root,
    wm,
    destroy() {
      wm.closeAll();
      cleanups.forEach((fn) => fn());
    },
  };
}

interface PowerMenuEl extends HTMLElement {
  sync(s: DesktopSettings): void;
}

function buildPowerMenu(
  session: SessionActions,
  close: () => void,
  openSettings: () => void,
  lockScreen: () => void,
): PowerMenuEl {
  const item = (icon: string, label: string, fn: () => void) =>
    h(
      'button',
      {
        class: 'menu-item',
        role: 'menuitem',
        type: 'button',
        onclick: () => {
          close();
          fn();
        },
      },
      h('span', { class: 'menu-icon', html: icon }),
      label,
    );

  const darkToggle = h(
    'button',
    {
      class: 'qt',
      type: 'button',
      'aria-pressed': 'true',
      onclick: () => settingsStore.update({ style: settingsStore.get().style === 'dark' ? 'light' : 'dark' }),
    },
    h('span', { html: icons.pin }),
    h('span', { class: 'qt-label' }, 'Dark Style'),
  );

  const el = Object.assign(
    h(
      'div',
      { class: 'popup-menu power-menu', role: 'menu', hidden: true },
      h(
        'div',
        { class: 'power-header' },
        h(
          'div',
          { class: 'power-user' },
          h('span', { class: 'power-avatar' }, profile.avatarInitials),
          h('div', {}, h('strong', {}, profile.username), h('small', {}, `${os.name} ${os.version}`)),
        ),
        h(
          'div',
          { class: 'power-actions' },
          h('button', {
            class: 'icon-btn round',
            type: 'button',
            title: 'Settings',
            'aria-label': 'Open Settings',
            html: icons.gear,
            onclick: () => {
              close();
              openSettings();
            },
          }),
          h('button', {
            class: 'icon-btn round',
            type: 'button',
            title: 'Lock Screen',
            'aria-label': 'Lock Screen',
            html: icons.lock,
            onclick: lockScreen,
          }),
        ),
      ),
      h(
        'div',
        { class: 'quick-toggles' },
        h('span', { class: 'qt on' }, h('span', { html: icons.wifi }), 'Wi-Fi'),
        h('span', { class: 'qt on' }, h('span', { html: icons.volume }), 'Sound'),
        darkToggle,
      ),
      h('div', { class: 'menu-sep' }),
      item(icons.logout, 'Log Out (back to terminal)', session.logout),
      item(icons.restart, 'Restart…', session.reboot),
      item(icons.power, 'Power Off…', session.shutdown),
    ),
    {
      sync(s: DesktopSettings) {
        const isDark = s.style === 'dark';
        darkToggle.classList.toggle('on', isDark);
        darkToggle.setAttribute('aria-pressed', String(isDark));
      },
    },
  );
  el.sync(settingsStore.get());
  return el;
}

interface CalendarPopoverEl extends HTMLElement {
  render(): void;
}

function buildCalendarPopover(_close: () => void): CalendarPopoverEl {
  let cursor = new Date();
  const titleEl = h('div', { class: 'cal-month-title' });
  const gridEl = h('div', { class: 'cal-grid' });
  const dndBtn = h(
    'button',
    {
      class: 'ubuntu-switch',
      type: 'button',
      role: 'switch',
      'aria-label': 'Do Not Disturb',
      onclick: () => {
        settingsStore.update({ doNotDisturb: !settingsStore.get().doNotDisturb });
        render();
      },
    },
    h('span', { class: 'ubuntu-switch-knob' }),
  );

  const render = () => {
    const now = new Date();
    const year = cursor.getFullYear();
    const month = cursor.getMonth();
    titleEl.textContent = cursor.toLocaleDateString(undefined, { month: 'long', year: 'numeric' });

    const headers = ['M', 'T', 'W', 'T', 'F', 'S', 'S'].map((d) => h('span', { class: 'cal-dow' }, d));
    const firstDay = (new Date(year, month, 1).getDay() + 6) % 7;
    const daysInMonth = new Date(year, month + 1, 0).getDate();
    const prevMonthDays = new Date(year, month, 0).getDate();

    const cells: HTMLElement[] = [...headers];
    for (let i = firstDay - 1; i >= 0; i--) {
      cells.push(h('span', { class: 'cal-day muted' }, String(prevMonthDays - i)));
    }
    for (let d = 1; d <= daysInMonth; d++) {
      const isToday = d === now.getDate() && month === now.getMonth() && year === now.getFullYear();
      cells.push(h('span', { class: `cal-day ${isToday ? 'today' : ''}` }, String(d)));
    }
    const rem = (7 - ((firstDay + daysInMonth) % 7)) % 7;
    for (let d = 1; d <= rem; d++) {
      cells.push(h('span', { class: 'cal-day muted' }, String(d)));
    }
    gridEl.replaceChildren(...cells);

    const dnd = settingsStore.get().doNotDisturb;
    dndBtn.classList.toggle('on', dnd);
    dndBtn.setAttribute('aria-checked', String(dnd));
  };

  const el = Object.assign(
    h(
      'div',
      { class: 'popup-menu calendar-popover', role: 'dialog', 'aria-label': 'Calendar and notifications', hidden: true },
      h(
        'div',
        { class: 'cal-notif-pane' },
        h(
          'div',
          { class: 'cal-notif-card' },
          h('strong', {}, `${os.name} ${os.version}`),
          h('p', { class: 'muted small' }, 'All portfolio apps & terminal services running.'),
        ),
        h('div', { class: 'cal-dnd-row' }, h('span', { class: 'small' }, 'Do Not Disturb'), dndBtn),
      ),
      h(
        'div',
        { class: 'cal-pane' },
        h(
          'div',
          { class: 'cal-header' },
          h('button', {
            class: 'icon-btn',
            type: 'button',
            'aria-label': 'Previous month',
            html: icons.back,
            onclick: () => {
              cursor = new Date(cursor.getFullYear(), cursor.getMonth() - 1, 1);
              render();
            },
          }),
          titleEl,
          h('button', {
            class: 'icon-btn',
            type: 'button',
            'aria-label': 'Next month',
            html: icons.forward,
            onclick: () => {
              cursor = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 1);
              render();
            },
          }),
        ),
        gridEl,
      ),
    ),
    { render },
  );

  render();
  return el;
}

interface LockScreenEl extends HTMLElement {
  updateTime(): void;
  focusUnlock(): void;
}

function buildLockScreen(onUnlock: () => void): LockScreenEl {
  const timeEl = h('div', { class: 'lock-time' });
  const dateEl = h('div', { class: 'lock-date' });
  const unlockBtn = h('button', { class: 'btn primary lock-unlock', type: 'button', onclick: onUnlock }, 'Unlock Session');

  const updateTime = () => {
    const d = new Date();
    timeEl.textContent = d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' });
    dateEl.textContent = d.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' });
  };
  updateTime();

  const el = Object.assign(
    h(
      'div',
      { class: 'lock-screen', role: 'dialog', 'aria-modal': 'true', 'aria-label': 'Locked screen', hidden: true },
      timeEl,
      dateEl,
      h('div', { class: 'lock-avatar' }, profile.avatarInitials),
      h('div', { class: 'lock-user' }, profile.username),
      unlockBtn,
    ),
    {
      updateTime,
      focusUnlock: () => setTimeout(() => unlockBtn.focus(), 40),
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
