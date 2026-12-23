import type { Desktop } from '../desktop/desktop';
import {
  boxesIntersect,
  defaultGridSlots,
  findNearestFreeSlot,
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
import { WIN11_GRID_PAD, win11GridMetrics, win11SlotToPoint, win11SnapGroupToGrid } from './grid';
import { winIcons } from './icons';
import {
  DEFAULT_WIFI_NETWORK,
  WIN11_ACCENTS,
  WIN11_WALLPAPERS,
  winPelSettings,
  type Win11DesktopSort,
  type WinPelSettings,
} from './settings';

const DEFAULT_PINNED = ['explorer', 'browser', 'terminal', 'resume', 'projects', 'about', 'contact', 'notepad', 'settings'];
const DRAG_THRESHOLD = 5;

type NewDesktopItemKind =
  | 'folder'
  | 'shortcut'
  | 'bitmap'
  | 'word'
  | 'ppt'
  | 'py'
  | 'rar'
  | 'txt'
  | 'excel'
  | 'zip';

interface StoredCustomIcon {
  id: string;
  label: string;
  kind: NewDesktopItemKind;
  modified: number;
  createdAt?: number;
}

interface WinDesktopIcon {
  id: string;
  label: string;
  icon: string;
  size: number;
  itemType: string;
  modified: number;
  createdAt?: number;
  removable?: boolean;
  custom?: boolean;
  kind?: NewDesktopItemKind;
  open: () => void;
}

function formatWinDateTime(ts: number): string {
  const d = new Date(ts);
  const month = d.getMonth() + 1;
  const day = d.getDate();
  const year = d.getFullYear();
  let hours = d.getHours();
  const suffix = hours >= 12 ? 'pm' : 'am';
  hours = hours % 12 || 12;
  const minutes = String(d.getMinutes()).padStart(2, '0');
  return `${month}/${day}/${year} ${hours}:${minutes} ${suffix}`;
}

const NEW_ITEM_DEFS: readonly {
  kind: NewDesktopItemKind;
  menuLabel: string;
  baseName: string;
  ext: string;
  itemType: string;
  size: number;
  icon: () => string;
}[] = [
  { kind: 'folder', menuLabel: 'Folder', baseName: 'New folder', ext: '', itemType: '0-folder', size: 0, icon: () => winIcons.folder },
  { kind: 'shortcut', menuLabel: 'Shortcut', baseName: 'New Shortcut', ext: '.lnk', itemType: '1-lnk', size: 1, icon: () => winIcons.newShortcut },
  { kind: 'bitmap', menuLabel: 'Bitmap image', baseName: 'New Bitmap Image', ext: '.bmp', itemType: '2-bmp', size: 12, icon: () => winIcons.newBitmap },
  { kind: 'word', menuLabel: 'Microsoft Word Document', baseName: 'New Microsoft Word Document', ext: '.docx', itemType: '3-docx', size: 8, icon: () => winIcons.newWord },
  { kind: 'ppt', menuLabel: 'Microsoft PowerPoint Presentation', baseName: 'New Microsoft PowerPoint Presentation', ext: '.pptx', itemType: '4-pptx', size: 24, icon: () => winIcons.newPpt },
  { kind: 'py', menuLabel: 'PY File', baseName: 'New PY File', ext: '.py', itemType: '5-py', size: 2, icon: () => winIcons.newPy },
  { kind: 'rar', menuLabel: 'WinRAR archive', baseName: 'New WinRAR archive', ext: '.rar', itemType: '6-rar', size: 16, icon: () => winIcons.newRar },
  { kind: 'txt', menuLabel: 'Text Document', baseName: 'New Text Document', ext: '.txt', itemType: '7-txt', size: 1, icon: () => winIcons.textFile },
  { kind: 'excel', menuLabel: 'Microsoft Excel Worksheet', baseName: 'New Microsoft Excel Worksheet', ext: '.xlsx', itemType: '8-xlsx', size: 10, icon: () => winIcons.newExcel },
  { kind: 'zip', menuLabel: 'WinRAR ZIP archive', baseName: 'New WinRAR ZIP archive', ext: '.zip', itemType: '9-zip', size: 14, icon: () => winIcons.newZip },
];

type UndoEntry =
  | { type: 'delete'; items: { icon: WinDesktopIcon; slot?: GridSlot; free?: Point }[] }
  | { type: 'create'; id: string };

function parseCustomIcons(raw: string | null): StoredCustomIcon[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    const validKinds = new Set<NewDesktopItemKind>(NEW_ITEM_DEFS.map((d) => d.kind));
    return parsed.filter(
      (item): item is StoredCustomIcon =>
        Boolean(item) &&
        typeof item === 'object' &&
        typeof item.id === 'string' &&
        typeof item.label === 'string' &&
        validKinds.has(item.kind) &&
        typeof item.modified === 'number',
    );
  } catch {
    return [];
  }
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

  const displayFilter = h('div', { class: 'w11-display-filter', 'aria-hidden': 'true' });

  const syncCustomToFs = (label: string, kind: NewDesktopItemKind) => {
    if (fs.isFrozen) return;
    const full = `${HOME}/Desktop/${label}`;
    try {
      if (kind === 'folder') fs.mkdir(full);
      else if (!fs.get(full)) fs.writeFile(full, '', 'text');
    } catch {
    }
  };

  const removeCustomFromFs = (label: string) => {
    if (fs.isFrozen) return;
    const desktopDir = fs.get(`${HOME}/Desktop`);
    if (desktopDir && desktopDir.type === 'dir') desktopDir.children.delete(label);
  };

  const renameCustomInFs = (oldLabel: string, newLabel: string) => {
    if (fs.isFrozen || oldLabel === newLabel) return;
    const desktopDir = fs.get(`${HOME}/Desktop`);
    if (!desktopDir || desktopDir.type !== 'dir') return;
    const node = desktopDir.children.get(oldLabel);
    if (!node) return;
    desktopDir.children.delete(oldLabel);
    node.name = newLabel;
    desktopDir.children.set(newLabel, node);
  };

  const makeCustomIcon = (entry: StoredCustomIcon): WinDesktopIcon => {
    const def = NEW_ITEM_DEFS.find((d) => d.kind === entry.kind) ?? NEW_ITEM_DEFS[0];
    syncCustomToFs(entry.label, entry.kind);
    const di: WinDesktopIcon = {
      id: entry.id,
      label: entry.label,
      icon: def.icon(),
      size: def.size,
      itemType: def.itemType,
      modified: entry.modified,
      createdAt: entry.createdAt ?? entry.modified,
      removable: true,
      custom: true,
      kind: entry.kind,
      open: () => {
        const full = `${HOME}/Desktop/${di.label}`;
        if (entry.kind === 'folder') wm.open('explorer', full);
        else if (entry.kind === 'txt' || entry.kind === 'py' || entry.kind === 'shortcut') wm.open('notepad', full);
        else wm.open('explorer', `${HOME}/Desktop`);
      },
    };
    return di;
  };

  const desktopIcons: WinDesktopIcon[] = [
    { id: 'this-pc', label: 'This PC', icon: winIcons.thisPc, size: 100, itemType: '0-sys', modified: 1700000001000, removable: false, open: () => wm.open('explorer', 'this-pc') },
    { id: 'recycle-bin', label: 'Recycle Bin', icon: winIcons.recycleBin, size: 20, itemType: '0-sys', modified: 1700000002000, removable: false, open: () => wm.open('explorer', 'recycle-bin') },
    { id: 'about', label: 'About Me', icon: winIcons.about, size: 48, itemType: '1-app', modified: 1700000006000, removable: true, open: () => wm.open('about') },
    { id: 'projects', label: 'Projects', icon: winIcons.projects, size: 180, itemType: '0-folder', modified: 1700000007000, removable: true, open: () => wm.open('projects') },
    { id: 'resume', label: 'resume.pdf', icon: winIcons.pdf, size: 320, itemType: '2-pdf', modified: 1700000005000, removable: true, open: () => wm.open('resume') },
    { id: 'contact', label: 'Contact', icon: winIcons.contact, size: 36, itemType: '1-app', modified: 1700000004000, removable: true, open: () => wm.open('contact') },
    { id: 'terminal', label: 'Terminal', icon: winIcons.terminal, size: 64, itemType: '1-app', modified: 1700000003000, removable: true, open: () => wm.open('terminal') },
    { id: 'browser', label: 'Browser', icon: winIcons.browser, size: 140, itemType: '1-app', modified: 1700000008000, removable: true, open: () => wm.open('browser') },
    ...parseCustomIcons(storageGet('winpel.customIcons')).map(makeCustomIcon),
  ];

  const getDesktopIds = () => desktopIcons.map((d) => d.id);
  let iconSlots: Record<string, GridSlot> = parseGridSlots(storageGet('winpel.iconSlots'), getDesktopIds()) ?? {};
  const freePositions: Record<string, Point> = {};
  let iconPositions: Record<string, Point> = {};
  const selectedIds = new Set<string>();
  const undoStack: UndoEntry[] = [];
  let lastCtxPoint: Point | null = null;
  let layoutInitialized = false;

  const persistCustomIcons = () => {
    const custom: StoredCustomIcon[] = desktopIcons
      .filter((d) => d.custom && d.kind)
      .map((d) => ({
        id: d.id,
        label: d.label,
        kind: d.kind!,
        modified: d.modified,
        createdAt: d.createdAt ?? d.modified,
      }));
    storageSet('winpel.customIcons', JSON.stringify(custom));
  };

  const rubberband = h('div', { class: 'w11-rubberband', hidden: true });
  const iconGrid = h('div', { class: 'w11-desktop-icons' });
  const iconButtons = new Map<string, HTMLButtonElement>();
  const workArea = h('main', { class: 'w11-work-area' }, iconGrid, rubberband, wm.layer);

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

  const getSortedIds = (sortBy: Win11DesktopSort): string[] => {
    const copy = [...desktopIcons];
    copy.sort((a, b) => {
      if (sortBy === 'size') return b.size - a.size || a.label.localeCompare(b.label);
      if (sortBy === 'type') return a.itemType.localeCompare(b.itemType) || a.label.localeCompare(b.label);
      if (sortBy === 'date') return b.modified - a.modified || a.label.localeCompare(b.label);
      return a.label.localeCompare(b.label, undefined, { numeric: true, sensitivity: 'base' });
    });
    return copy.map((d) => d.id);
  };

  const applyIconLayout = (reset = false, orderedIds?: string[]) => {
    const s = winPelSettings.get();
    iconGrid.hidden = !s.showDesktopIcons;
    if (!s.showDesktopIcons) {
      selectedIds.clear();
      rubberband.hidden = true;
    }
    const m = currentGrid();
    const ids = orderedIds ?? (s.autoArrangeIcons ? getSortedIds(s.desktopSort) : getDesktopIds());
    iconGrid.style.setProperty('--icon-w', `${m.iconW}px`);
    iconGrid.style.setProperty('--icon-h', `${m.iconH}px`);
    iconGrid.style.setProperty('--icon-img', `${m.imgSize}px`);
    iconGrid.style.setProperty('--icon-font', `${m.fontSize}px`);

    if (reset || !layoutInitialized || s.autoArrangeIcons) {
      const defaults = defaultGridSlots(ids, m.cols, m.rows, 'top-left', isMobile());
      iconSlots =
        reset || s.autoArrangeIcons
          ? defaults
          : fitSlotsToBounds(ids, { ...defaults, ...iconSlots }, m.cols, m.rows, 'top-left', isMobile());
      layoutInitialized = true;
      if (reset || s.autoArrangeIcons) {
        for (const id of Object.keys(freePositions)) delete freePositions[id];
      }
    } else {
      iconSlots = fitSlotsToBounds(ids, iconSlots, m.cols, m.rows, 'top-left', isMobile());
    }

    const area = measureWorkArea();
    iconPositions = {};
    for (const di of desktopIcons) {
      const btn = iconButtons.get(di.id);
      if (!btn) continue;
      const freePt = !s.alignIconsToGrid ? freePositions[di.id] : undefined;
      const pos = freePt
        ? {
            x: Math.max(0, Math.min(freePt.x, Math.max(0, area.w - m.iconW))),
            y: Math.max(0, Math.min(freePt.y, Math.max(0, area.h - m.iconH))),
          }
        : win11SlotToPoint(iconSlots[di.id] ?? { col: 0, row: 0 }, m);
      iconPositions[di.id] = pos;
      btn.style.left = `${pos.x}px`;
      btn.style.top = `${pos.y}px`;
    }
    syncSelection();
  };

  const sortDesktopIcons = (sortBy: Win11DesktopSort) => {
    winPelSettings.update({ desktopSort: sortBy });
    const ordered = getSortedIds(sortBy);
    applyIconLayout(true, ordered);
    storageSet('winpel.iconSlots', JSON.stringify(iconSlots));
    refreshDesktop();
  };

  const deleteDesktopIcons = (ids: string[]) => {
    const targets = desktopIcons.filter((d) => ids.includes(d.id) && d.removable !== false);
    if (!targets.length) return;
    const saved = targets.map((di) => ({
      icon: di,
      slot: iconSlots[di.id] ? { ...iconSlots[di.id] } : undefined,
      free: freePositions[di.id] ? { ...freePositions[di.id] } : undefined,
    }));
    undoStack.push({ type: 'delete', items: saved });
    for (const di of targets) {
      if (di.custom) removeCustomFromFs(di.label);
      const idx = desktopIcons.findIndex((x) => x.id === di.id);
      if (idx !== -1) desktopIcons.splice(idx, 1);
      iconButtons.get(di.id)?.remove();
      iconButtons.delete(di.id);
      selectedIds.delete(di.id);
      delete iconSlots[di.id];
      delete freePositions[di.id];
    }
    persistCustomIcons();
    applyIconLayout(false);
    storageSet('winpel.iconSlots', JSON.stringify(iconSlots));
  };

  const startRenameIcon = (di: WinDesktopIcon) => {
    if (!di.custom) return;
    hideFolderTip();
    const btn = iconButtons.get(di.id);
    const lblEl = btn?.querySelector('.w11-desktop-icon-label');
    if (!btn || !lblEl) return;
    const input = h('input', {
      class: 'w11-desktop-icon-rename',
      type: 'text',
      value: di.label,
      'aria-label': `Rename ${di.label}`,
    });
    let finished = false;
    const finish = (commit: boolean) => {
      if (finished) return;
      finished = true;
      const next = input.value.trim();
      if (commit && next && next !== di.label && !/[\\/]/.test(next)) {
        const collision = desktopIcons.some((d) => d.id !== di.id && d.label.toLowerCase() === next.toLowerCase());
        if (!collision) {
          renameCustomInFs(di.label, next);
          di.label = next;
          di.modified = Date.now();
          btn.setAttribute('aria-label', `${next}. Double-click or press Enter to open.`);
          persistCustomIcons();
        }
      }
      lblEl.textContent = di.label;
      if (winPelSettings.get().autoArrangeIcons) applyIconLayout(false);
    };
    input.addEventListener('pointerdown', (e) => e.stopPropagation());
    input.addEventListener('click', (e) => e.stopPropagation());
    input.addEventListener('dblclick', (e) => e.stopPropagation());
    input.addEventListener('keydown', (e) => {
      e.stopPropagation();
      if (e.key === 'Enter') {
        e.preventDefault();
        finish(true);
      } else if (e.key === 'Escape') {
        e.preventDefault();
        finish(false);
      }
    });
    input.addEventListener('blur', () => finish(true));
    lblEl.replaceChildren(input);
    input.focus();
    const dotIdx = di.kind === 'folder' ? -1 : di.label.lastIndexOf('.');
    input.setSelectionRange(0, dotIdx > 0 ? dotIdx : di.label.length);
  };

  const createNewDesktopItem = (kind: NewDesktopItemKind) => {
    const def = NEW_ITEM_DEFS.find((d) => d.kind === kind);
    if (!def) return;
    if (!winPelSettings.get().showDesktopIcons) {
      winPelSettings.update({ showDesktopIcons: true });
    }
    if (!layoutInitialized) applyIconLayout(false);
    const existing = new Set(desktopIcons.map((d) => d.label.toLowerCase()));
    let label = `${def.baseName}${def.ext}`;
    let counter = 2;
    while (existing.has(label.toLowerCase())) {
      label = `${def.baseName} (${counter})${def.ext}`;
      counter++;
    }
    const id = `custom-${Date.now()}-${Math.floor(Math.random() * 1000)}`;
    const now = Date.now();
    const icon = makeCustomIcon({ id, label, kind, modified: now, createdAt: now });
    desktopIcons.push(icon);
    mountDesktopIcon(icon);
    const s = winPelSettings.get();
    const m = currentGrid();
    const occupied = new Set(Object.values(iconSlots).map((slot) => `${slot.col},${slot.row}`));
    const gridMaxX = WIN11_GRID_PAD + m.cols * m.cellW;
    const gridMaxY = WIN11_GRID_PAD + m.rows * m.cellH;
    const isOffset =
      !lastCtxPoint ||
      lastCtxPoint.x < WIN11_GRID_PAD ||
      lastCtxPoint.y < WIN11_GRID_PAD ||
      lastCtxPoint.x >= gridMaxX ||
      lastCtxPoint.y >= gridMaxY;
    const preferred: GridSlot = lastCtxPoint
      ? {
          col: Math.max(0, Math.min(m.cols - 1, Math.floor((lastCtxPoint.x - WIN11_GRID_PAD) / m.cellW))),
          row: Math.max(0, Math.min(m.rows - 1, Math.floor((lastCtxPoint.y - WIN11_GRID_PAD) / m.cellH))),
        }
      : { col: 0, row: 0 };
    const placed = findNearestFreeSlot(preferred, occupied, m.cols, m.rows);
    iconSlots[id] = placed;
    if (!s.alignIconsToGrid && !s.autoArrangeIcons && lastCtxPoint && !isOffset) {
      const area = measureWorkArea();
      freePositions[id] = {
        x: Math.max(0, Math.min(lastCtxPoint.x - m.iconW / 2, Math.max(0, area.w - m.iconW))),
        y: Math.max(0, Math.min(lastCtxPoint.y - m.iconH / 2, Math.max(0, area.h - m.iconH))),
      };
    }
    undoStack.push({ type: 'create', id });
    selectedIds.clear();
    selectedIds.add(id);
    persistCustomIcons();
    applyIconLayout(false);
    storageSet('winpel.iconSlots', JSON.stringify(iconSlots));
  };

  const undoLastDesktopAction = () => {
    const entry = undoStack.pop();
    if (!entry) return;
    if (entry.type === 'delete') {
      selectedIds.clear();
      for (const saved of entry.items) {
        if (desktopIcons.some((d) => d.id === saved.icon.id)) continue;
        if (saved.icon.custom && saved.icon.kind) syncCustomToFs(saved.icon.label, saved.icon.kind);
        desktopIcons.push(saved.icon);
        mountDesktopIcon(saved.icon);
        if (saved.slot) iconSlots[saved.icon.id] = saved.slot;
        if (saved.free) freePositions[saved.icon.id] = saved.free;
        selectedIds.add(saved.icon.id);
      }
    } else {
      const idx = desktopIcons.findIndex((d) => d.id === entry.id);
      if (idx !== -1) {
        const removed = desktopIcons[idx];
        if (removed.custom) removeCustomFromFs(removed.label);
        desktopIcons.splice(idx, 1);
      }
      iconButtons.get(entry.id)?.remove();
      iconButtons.delete(entry.id);
      selectedIds.delete(entry.id);
      delete iconSlots[entry.id];
      delete freePositions[entry.id];
    }
    persistCustomIcons();
    applyIconLayout(false);
    storageSet('winpel.iconSlots', JSON.stringify(iconSlots));
  };

  const folderTip = h('div', { class: 'w11-folder-tip', role: 'tooltip', hidden: true });
  let tipTimer: number | null = null;
  let tipX = 0;
  let tipY = 0;

  const hideFolderTip = () => {
    if (tipTimer !== null) {
      window.clearTimeout(tipTimer);
      tipTimer = null;
    }
    folderTip.hidden = true;
  };

  const showFolderTip = (di: WinDesktopIcon) => {
    const items = fs.list(`${HOME}/Desktop/${di.label}`);
    const statusLine = items.length === 0 ? 'Empty folder' : `Files: ${items.length} item${items.length === 1 ? '' : 's'}`;
    folderTip.replaceChildren(
      h('div', {}, `Date created: ${formatWinDateTime(di.createdAt ?? di.modified)}`),
      h('div', {}, 'Availability status: Sync pending'),
      h('div', {}, statusLine),
    );
    folderTip.hidden = false;
    const tw = folderTip.offsetWidth || 220;
    const th = folderTip.offsetHeight || 62;
    const left = Math.max(8, Math.min(tipX + 6, window.innerWidth - tw - 8));
    const top = Math.max(8, Math.min(tipY + 14, window.innerHeight - 50 - th));
    folderTip.style.left = `${left}px`;
    folderTip.style.top = `${top}px`;
  };

  const scheduleFolderTip = (di: WinDesktopIcon, e: PointerEvent) => {
    if (!di.custom || di.kind !== 'folder') return;
    hideFolderTip();
    tipX = e.clientX;
    tipY = e.clientY;
    tipTimer = window.setTimeout(() => {
      tipTimer = null;
      if (ctxMenu.hidden && !iconButtons.get(di.id)?.querySelector('.w11-desktop-icon-rename')) {
        showFolderTip(di);
      }
    }, 360);
  };

  let openIconMenu: (di: WinDesktopIcon, e: MouseEvent) => void = () => {};

  function mountDesktopIcon(di: WinDesktopIcon) {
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

    btn.addEventListener('pointerenter', (e) => scheduleFolderTip(di, e));
    btn.addEventListener('pointermove', (e) => {
      tipX = e.clientX;
      tipY = e.clientY;
    });
    btn.addEventListener('pointerleave', hideFolderTip);

    btn.addEventListener('click', (e) => {
      hideFolderTip();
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
      hideFolderTip();
      if (!suppressClick) di.open();
    });

    btn.addEventListener('contextmenu', (e) => {
      hideFolderTip();
      e.preventDefault();
      e.stopPropagation();
      if (!selectedIds.has(di.id)) {
        selectedIds.clear();
        selectedIds.add(di.id);
        syncSelection();
      }
      openIconMenu(di, e);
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
    let lastDx = 0;
    let lastDy = 0;

    const clearDrag = () => {
      for (const id of movingIds) {
        const el = iconButtons.get(id);
        if (el) {
          el.classList.remove('dragging');
          el.style.translate = '';
        }
      }
    };

    btn.addEventListener('pointerdown', (e) => {
      hideFolderTip();
      if (e.button !== 0 || ptr !== null) return;
      e.stopPropagation();
      if (!layoutInitialized) applyIconLayout();
      ptr = e.pointerId;
      sx = e.clientX;
      sy = e.clientY;
      lastDx = 0;
      lastDy = 0;
      dragging = false;
      previewSlots = null;
      btn.setPointerCapture(e.pointerId);
    });

    btn.addEventListener('pointermove', (e) => {
      if (e.pointerId !== ptr || !btn.hasPointerCapture(e.pointerId)) return;
      const dx = e.clientX - sx;
      const dy = e.clientY - sy;
      lastDx = dx;
      lastDy = dy;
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
      const s = winPelSettings.get();
      const m = currentGrid();
      const targets: Record<string, Point> = {};
      for (const id of movingIds) {
        const o = origins[id];
        const el = iconButtons.get(id);
        if (!o || !el) continue;
        targets[id] = { x: o.x + dx, y: o.y + dy };
        el.style.translate = `${dx}px ${dy}px`;
      }
      if (s.alignIconsToGrid && !s.autoArrangeIcons) {
        previewSlots = win11SnapGroupToGrid(movingIds, targets, iconSlots, m);
      } else {
        previewSlots = null;
      }
    });

    const endDrag = (e: PointerEvent) => {
      if (e.pointerId !== ptr) return;
      ptr = null;
      const wasDragging = dragging;
      const committed = wasDragging ? previewSlots : null;
      const savedMoving = [...movingIds];
      const savedOrigins = { ...origins };
      dragging = false;
      clearDrag();
      movingIds = [];
      previewSlots = null;
      if (wasDragging) {
        const s = winPelSettings.get();
        if (committed) {
          iconSlots = committed;
          applyIconLayout(false);
          storageSet('winpel.iconSlots', JSON.stringify(iconSlots));
        } else if (!s.alignIconsToGrid) {
          for (const id of savedMoving) {
            const o = savedOrigins[id];
            if (o) freePositions[id] = { x: o.x + lastDx, y: o.y + lastDy };
          }
          applyIconLayout(false);
        }
        window.setTimeout(() => { suppressClick = false; }, 0);
      }
    };
    btn.addEventListener('pointerup', endDrag);
    btn.addEventListener('lostpointercapture', endDrag);
    iconGrid.append(btn);
  }

  for (const di of desktopIcons) mountDesktopIcon(di);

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
    for (const id of getDesktopIds()) {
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

  const lockScreen = buildWin11LockScreen(() => {
    lockScreen.hidden = true;
  });
  const showLockScreen = () => {
    closeAllFlyouts();
    lockScreen.updateTime();
    lockScreen.hidden = false;
    lockScreen.focusSignIn();
  };

  const startMenu = buildStartMenu(fs, wm, session, () => closeAllFlyouts(), showLockScreen);

  const quickSettings = buildQuickSettings((page = 'personalization') => {
    closeAllFlyouts();
    wm.open('settings', page);
  });

  const calendarFlyout = buildCalendarFlyout();

  const ctxMenu = h('div', { class: 'w11-flyout w11-ctx-menu w11-desktop-ctx', role: 'menu', hidden: true });
  const ctxSubmenu = h('div', { class: 'w11-flyout w11-ctx-menu w11-ctx-submenu', role: 'menu', hidden: true });
  let activeSubKey: string | null = null;
  let activeSubTrigger: HTMLButtonElement | null = null;
  let subHideTimer: number | null = null;

  const cancelSubHide = () => {
    if (subHideTimer !== null) {
      window.clearTimeout(subHideTimer);
      subHideTimer = null;
    }
  };

  const scheduleSubHide = () => {
    cancelSubHide();
    subHideTimer = window.setTimeout(() => {
      subHideTimer = null;
      hideSubmenu();
    }, 160);
  };

  const hideSubmenu = () => {
    cancelSubHide();
    ctxSubmenu.hidden = true;
    activeSubKey = null;
    activeSubTrigger?.classList.remove('open');
    activeSubTrigger = null;
  };

  ctxSubmenu.addEventListener('pointerenter', cancelSubHide);

  const makeMenuBtn = (opts: {
    label: string;
    icon?: string;
    indicator?: 'dot' | 'check' | 'none';
    shortcut?: string;
    hasSub?: boolean;
    disabled?: boolean;
    variant?: 'main' | 'view' | 'sort' | 'new';
    onClick?: () => void;
    onEnter?: (btn: HTMLButtonElement) => void;
  }) => {
    const variant = opts.variant ?? 'main';
    const ind =
      opts.indicator === 'check'
        ? winIcons.check
        : opts.indicator === 'dot'
          ? winIcons.ctxDot
          : '';
    const needsIndCol = variant === 'view' || variant === 'sort';
    const needsIcoCol = variant !== 'sort';
    const cls = `w11-menu-item w11-ctx-row ${variant}${opts.disabled ? ' disabled' : ''}`;
    const btn = h(
      'button',
      {
        class: cls,
        role: 'menuitem',
        type: 'button',
        disabled: opts.disabled,
        'aria-haspopup': opts.hasSub ? 'menu' : undefined,
        onclick: (e: Event) => {
          e.stopPropagation();
          if (opts.hasSub) {
            cancelSubHide();
            opts.onEnter?.(btn);
            return;
          }
          if (opts.disabled) return;
          closeAllFlyouts();
          opts.onClick?.();
        },
        onpointerenter: () => {
          if (opts.hasSub) {
            cancelSubHide();
            opts.onEnter?.(btn);
          } else if (variant === 'main') {
            scheduleSubHide();
          } else {
            cancelSubHide();
          }
        },
      },
      needsIndCol ? h('span', { class: 'w11-menu-ind', html: ind }) : null,
      needsIcoCol ? h('span', { class: 'w11-menu-ico', html: opts.icon ?? '' }) : null,
      h('span', { class: 'w11-menu-lbl' }, opts.label),
      opts.shortcut ? h('span', { class: 'w11-menu-shortcut' }, opts.shortcut) : null,
      opts.hasSub ? h('span', { class: 'w11-menu-chev', html: winIcons.chevronRight }) : null,
    );
    return btn;
  };

  const refreshDesktop = () => {
    iconGrid.classList.remove('refreshing');
    void iconGrid.offsetWidth;
    iconGrid.classList.add('refreshing');
  };

  const cycleNextBackground = () => {
    const cur = winPelSettings.get().wallpaper;
    const idx = WIN11_WALLPAPERS.findIndex((w) => w.id === cur);
    const next = WIN11_WALLPAPERS[(idx + 1) % WIN11_WALLPAPERS.length];
    winPelSettings.update({ wallpaper: next.id });
  };

  const exploreBackground = () => {
    const cur = winPelSettings.get().wallpaper;
    const wp = WIN11_WALLPAPERS.find((w) => w.id === cur) ?? WIN11_WALLPAPERS[0];
    window.open(wp.imageUrl, '_blank', 'noopener,noreferrer');
  };

  const showSubmenu = (key: 'view' | 'sort' | 'new', anchor: HTMLButtonElement) => {
    if (activeSubKey === key && !ctxSubmenu.hidden) return;
    activeSubTrigger?.classList.remove('open');
    activeSubKey = key;
    activeSubTrigger = anchor;
    anchor.classList.add('open');

    const s = winPelSettings.get();
    ctxSubmenu.classList.remove('sub-view', 'sub-sort', 'sub-new');
    ctxSubmenu.classList.add(`sub-${key}`);

    if (key === 'view') {
      ctxSubmenu.replaceChildren(
        makeMenuBtn({
          variant: 'view',
          label: 'Large icons',
          icon: winIcons.ctxLargeIcons,
          indicator: s.iconSize === 'large' ? 'dot' : 'none',
          shortcut: 'Ctrl+Shift+2',
          onClick: () => winPelSettings.update({ iconSize: 'large' }),
        }),
        makeMenuBtn({
          variant: 'view',
          label: 'Medium icons',
          icon: winIcons.ctxMediumIcons,
          indicator: s.iconSize === 'standard' ? 'dot' : 'none',
          shortcut: 'Ctrl+Shift+3',
          onClick: () => winPelSettings.update({ iconSize: 'standard' }),
        }),
        makeMenuBtn({
          variant: 'view',
          label: 'Small icons',
          icon: winIcons.ctxViewGrid,
          indicator: s.iconSize === 'small' ? 'dot' : 'none',
          shortcut: 'Ctrl+Shift+4',
          onClick: () => winPelSettings.update({ iconSize: 'small' }),
        }),
        h('div', { class: 'w11-menu-sep' }),
        makeMenuBtn({
          variant: 'view',
          label: 'Auto arrange icons',
          icon: winIcons.ctxAutoArrange,
          indicator: s.autoArrangeIcons ? 'check' : 'none',
          onClick: () => {
            const next = !winPelSettings.get().autoArrangeIcons;
            winPelSettings.update({ autoArrangeIcons: next });
            if (next) {
              applyIconLayout(true, getSortedIds(winPelSettings.get().desktopSort));
              storageSet('winpel.iconSlots', JSON.stringify(iconSlots));
            }
          },
        }),
        makeMenuBtn({
          variant: 'view',
          label: 'Align icons to grid',
          icon: winIcons.ctxAlignGrid,
          indicator: s.alignIconsToGrid ? 'check' : 'none',
          onClick: () => {
            const next = !winPelSettings.get().alignIconsToGrid;
            if (next) {
              for (const id of Object.keys(freePositions)) delete freePositions[id];
            }
            winPelSettings.update({ alignIconsToGrid: next });
            applyIconLayout(false);
          },
        }),
        makeMenuBtn({
          variant: 'view',
          label: 'Show desktop icons',
          icon: winIcons.ctxShowDesktopIcons,
          indicator: s.showDesktopIcons ? 'check' : 'none',
          onClick: () => winPelSettings.update({ showDesktopIcons: !winPelSettings.get().showDesktopIcons }),
        }),
      );
    } else if (key === 'sort') {
      const sortRows: [Win11DesktopSort, string][] = [
        ['name', 'Name'],
        ['size', 'Size'],
        ['type', 'Item type'],
        ['date', 'Date modified'],
      ];
      ctxSubmenu.replaceChildren(
        ...sortRows.map(([k, lbl]) =>
          makeMenuBtn({
            variant: 'sort',
            label: lbl,
            indicator: s.desktopSort === k ? 'dot' : 'none',
            onClick: () => sortDesktopIcons(k),
          }),
        ),
      );
    } else {
      ctxSubmenu.replaceChildren(
        ...NEW_ITEM_DEFS.map((def) =>
          makeMenuBtn({
            variant: 'new',
            label: def.menuLabel,
            icon: def.icon(),
            onClick: () => createNewDesktopItem(def.kind),
          }),
        ),
      );
    }

    ctxSubmenu.hidden = false;
    const ar = anchor.getBoundingClientRect();
    const mr = ctxMenu.getBoundingClientRect();
    const sw = ctxSubmenu.offsetWidth || 220;
    const sh = ctxSubmenu.offsetHeight || 200;
    const maxBottom = window.innerHeight - 50;

    let left = mr.right - 2;
    if (left + sw > window.innerWidth - 8) {
      left = Math.max(8, mr.left - sw + 2);
    }
    const top = Math.max(8, Math.min(ar.top - 5, maxBottom - sh));
    ctxSubmenu.style.left = `${left}px`;
    ctxSubmenu.style.top = `${top}px`;
  };

  const renderCtxMenu = (classic = false) => {
    hideSubmenu();
    ctxMenu.classList.toggle('classic', classic);
    const topUndo = undoStack[undoStack.length - 1];
    const undoLabel = topUndo?.type === 'create' ? 'Undo New' : 'Undo Delete';

    if (classic) {
      ctxMenu.replaceChildren(
        makeMenuBtn({ label: 'View', icon: winIcons.ctxViewGrid, hasSub: true, onEnter: (b) => showSubmenu('view', b) }),
        makeMenuBtn({ label: 'Sort by', icon: winIcons.ctxSortArrows, hasSub: true, onEnter: (b) => showSubmenu('sort', b) }),
        makeMenuBtn({ label: 'Refresh', icon: winIcons.refresh, onClick: refreshDesktop }),
        h('div', { class: 'w11-menu-sep' }),
        makeMenuBtn({ label: undoLabel, icon: winIcons.ctxUndo, shortcut: 'Ctrl+Z', onClick: undoLastDesktopAction }),
        makeMenuBtn({ label: 'New', icon: winIcons.ctxNew, hasSub: true, onEnter: (b) => showSubmenu('new', b) }),
        h('div', { class: 'w11-menu-sep' }),
        makeMenuBtn({ label: 'Display settings', icon: winIcons.ctxDisplay, onClick: () => wm.open('settings', 'system') }),
        makeMenuBtn({ label: 'Personalize', icon: winIcons.ctxPersonalize, onClick: () => wm.open('settings', 'personalization') }),
        makeMenuBtn({ label: 'Open in Terminal', icon: winIcons.terminal, onClick: () => wm.open('terminal') }),
      );
      return;
    }

    ctxMenu.replaceChildren(
      makeMenuBtn({ label: 'View', icon: winIcons.ctxViewGrid, hasSub: true, onEnter: (b) => showSubmenu('view', b) }),
      makeMenuBtn({ label: 'Sort by', icon: winIcons.ctxSortArrows, hasSub: true, onEnter: (b) => showSubmenu('sort', b) }),
      makeMenuBtn({ label: 'Refresh', icon: winIcons.refresh, onClick: refreshDesktop }),
      h('div', { class: 'w11-menu-sep' }),
      makeMenuBtn({ label: undoLabel, icon: winIcons.ctxUndo, shortcut: 'Ctrl+Z', onClick: undoLastDesktopAction }),
      makeMenuBtn({ label: 'New', icon: winIcons.ctxNew, hasSub: true, onEnter: (b) => showSubmenu('new', b) }),
      h('div', { class: 'w11-menu-sep' }),
      makeMenuBtn({ label: 'Explore background', icon: winIcons.ctxImage, onClick: exploreBackground }),
      makeMenuBtn({ label: 'Next background', icon: winIcons.ctxNextBg, onClick: cycleNextBackground }),
      makeMenuBtn({ label: 'Display settings', icon: winIcons.ctxDisplay, onClick: () => wm.open('settings', 'system') }),
      makeMenuBtn({ label: 'Personalize', icon: winIcons.ctxPersonalize, onClick: () => wm.open('settings', 'personalization') }),
      h('div', { class: 'w11-menu-sep' }),
      makeMenuBtn({ label: 'Open in Terminal', icon: winIcons.terminal, onClick: () => wm.open('terminal') }),
      h('div', { class: 'w11-menu-sep' }),
      makeMenuBtn({
        label: 'Show more options',
        icon: winIcons.ctxMoreOptions,
        onClick: () => {
          const rect = ctxMenu.getBoundingClientRect();
          renderCtxMenu(true);
          ctxMenu.hidden = false;
          const mw = ctxMenu.offsetWidth || 240;
          const mh = ctxMenu.offsetHeight || 280;
          ctxMenu.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - mw - 8))}px`;
          ctxMenu.style.top = `${Math.max(8, Math.min(rect.top, window.innerHeight - 50 - mh))}px`;
        },
      }),
    );
  };

  openIconMenu = (di: WinDesktopIcon, e: MouseEvent) => {
    closeAllFlyouts();
    hideSubmenu();
    const canDelete = di.removable !== false;
    ctxMenu.classList.remove('classic');
    ctxMenu.replaceChildren(
      makeMenuBtn({ label: 'Open', icon: di.icon, onClick: () => di.open() }),
      ...(di.custom
        ? [makeMenuBtn({ label: 'Rename', icon: winIcons.ctxPersonalize, shortcut: 'F2', onClick: () => startRenameIcon(di) })]
        : []),
      makeMenuBtn({ label: 'Open in Terminal', icon: winIcons.terminal, onClick: () => wm.open('terminal') }),
      ...(canDelete
        ? [
            h('div', { class: 'w11-menu-sep' }),
            makeMenuBtn({
              label: 'Delete',
              icon: winIcons.ctxUndo,
              shortcut: 'Del',
              onClick: () => deleteDesktopIcons(selectedIds.has(di.id) ? [...selectedIds] : [di.id]),
            }),
          ]
        : []),
    );
    ctxMenu.hidden = false;
    const mw = ctxMenu.offsetWidth || 220;
    const mh = ctxMenu.offsetHeight || 120;
    ctxMenu.style.left = `${Math.max(8, Math.min(e.clientX, window.innerWidth - mw - 8))}px`;
    ctxMenu.style.top = `${Math.max(8, Math.min(e.clientY, window.innerHeight - 50 - mh))}px`;
  };

  workArea.addEventListener('contextmenu', (e) => {
    if (e.target !== wm.layer && e.target !== workArea && e.target !== iconGrid) return;
    e.preventDefault();
    const rect = workArea.getBoundingClientRect();
    lastCtxPoint = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    closeAllFlyouts();
    renderCtxMenu(false);
    ctxMenu.hidden = false;
    const mw = ctxMenu.offsetWidth || 256;
    const mh = ctxMenu.offsetHeight || 396;
    ctxMenu.style.left = `${Math.max(8, Math.min(e.clientX, window.innerWidth - mw - 8))}px`;
    ctxMenu.style.top = `${Math.max(8, Math.min(e.clientY, window.innerHeight - 50 - mh))}px`;
  });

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

  const trayNetIco = h('span', { class: 'w11-tray-ico', html: winIcons.wifi });
  const trayVolIco = h('span', { class: 'w11-tray-ico', html: winIcons.volume });
  const trayBatIco = h('span', { class: 'w11-tray-ico', html: winIcons.battery });

  const trayMenu = h(
    'div',
    { class: 'w11-flyout w11-ctx-menu w11-tray-menu', role: 'menu', 'aria-label': 'Network and controls options', hidden: true },
    h(
      'button',
      {
        class: 'w11-menu-item w11-tray-menu-item',
        role: 'menuitem',
        type: 'button',
        onclick: () => {
          closeAllFlyouts();
          wm.open('settings', 'network:diagnose');
        },
      },
      h('span', { class: 'w11-menu-ico', html: winIcons.wrench }),
      h('span', {}, 'Diagnose network problems'),
    ),
    h('div', { class: 'w11-tray-menu-sep' }),
    h(
      'button',
      {
        class: 'w11-menu-item w11-tray-menu-item',
        role: 'menuitem',
        type: 'button',
        onclick: () => {
          closeAllFlyouts();
          wm.open('settings', 'network:speedtest');
        },
      },
      h('span', { class: 'w11-menu-ico', html: winIcons.speedTest }),
      h('span', {}, 'Perform speed test'),
    ),
    h('div', { class: 'w11-tray-menu-sep' }),
    h(
      'button',
      {
        class: 'w11-menu-item w11-tray-menu-item',
        role: 'menuitem',
        type: 'button',
        onclick: () => {
          closeAllFlyouts();
          wm.open('settings', 'network');
        },
      },
      h('span', { class: 'w11-menu-ico', html: winIcons.settingsGlyph }),
      h('span', {}, 'Network and Internet settings'),
    ),
  );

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
          quickSettings.resetPage();
          quickSettings.sync(winPelSettings.get());
          quickSettings.hidden = false;
          qsBtn.classList.add('active');
        }
      },
      oncontextmenu: (e: MouseEvent) => {
        e.preventDefault();
        e.stopPropagation();
        closeAllFlyouts();
        trayMenu.hidden = false;
        const r = qsBtn.getBoundingClientRect();
        const menuW = trayMenu.offsetWidth || 268;
        const left = Math.max(8, Math.min(r.right - menuW + 40, window.innerWidth - menuW - 8));
        trayMenu.style.left = `${left}px`;
        trayMenu.style.bottom = `${Math.max(50, window.innerHeight - r.top + 8)}px`;
        trayMenu.style.top = 'auto';
      },
    },
    trayNetIco,
    trayVolIco,
    trayBatIco,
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
    hideFolderTip();
    startMenu.close();
    quickSettings.hidden = true;
    calendarFlyout.hidden = true;
    ctxMenu.hidden = true;
    hideSubmenu();
    jumpMenu.hidden = true;
    trayMenu.hidden = true;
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
      t.closest('.w11-ctx-submenu') ||
      t.closest('.w11-taskbar')
    ) {
      return;
    }
    closeAllFlyouts();
  };
  const onDocKey = (e: KeyboardEvent) => {
    if (e.key === 'Escape') {
      closeAllFlyouts();
      return;
    }
    const target = e.target;
    if (
      target instanceof Element &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        (target as HTMLElement).isContentEditable)
    ) {
      return;
    }
    if (e.ctrlKey && e.shiftKey && !e.altKey) {
      if (e.code === 'Digit2') {
        e.preventDefault();
        winPelSettings.update({ iconSize: 'large' });
      } else if (e.code === 'Digit3') {
        e.preventDefault();
        winPelSettings.update({ iconSize: 'standard' });
      } else if (e.code === 'Digit4') {
        e.preventDefault();
        winPelSettings.update({ iconSize: 'small' });
      }
    } else if (e.ctrlKey && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 'z') {
      if (undoStack.length) {
        e.preventDefault();
        undoLastDesktopAction();
      }
    } else if (e.key === 'F2' && selectedIds.size === 1 && !wm.activeId) {
      const [id] = selectedIds;
      const di = desktopIcons.find((d) => d.id === id);
      if (di?.custom) {
        e.preventDefault();
        startRenameIcon(di);
      }
    } else if (e.key === 'Delete' && selectedIds.size && !wm.activeId) {
      e.preventDefault();
      deleteDesktopIcons([...selectedIds]);
    }
  };
  document.addEventListener('pointerdown', onDocClick);
  document.addEventListener('keydown', onDocKey);
  cleanups.push(() => {
    document.removeEventListener('pointerdown', onDocClick);
    document.removeEventListener('keydown', onDocKey);
  });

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

    const dim = Math.max(0, (100 - s.brightness) / 100) * 0.65;
    displayFilter.style.backgroundColor = s.nightLight
      ? `rgba(255, 165, 65, ${0.14 + dim * 0.15})`
      : `rgba(0, 0, 0, ${dim})`;
    displayFilter.style.filter = s.nightLight && dim > 0 ? `brightness(${s.brightness}%)` : '';
    displayFilter.style.backdropFilter = s.colorFilters ? 'grayscale(1)' : '';
    if (s.nightLight) {
      root.style.setProperty('--w11-dim-opacity', String(dim));
    }

    trayNetIco.innerHTML = s.airplaneMode ? winIcons.airplane : winIcons.wifi;
    trayNetIco.style.opacity = !s.airplaneMode && (!s.wifi || !s.wifiNetwork) ? '0.45' : '';
    trayVolIco.innerHTML = s.muted || s.volume === 0 ? winIcons.volumeMute : winIcons.volume;

    quickSettings.sync(s);
    applyIconLayout(false);
  };

  root.append(workArea, startMenu, quickSettings, calendarFlyout, ctxMenu, ctxSubmenu, jumpMenu, trayMenu, folderTip, taskbar, lockScreen, displayFilter);
  applySettings(winPelSettings.get());
  cleanups.push(winPelSettings.subscribe(applySettings));
  renderTaskbarApps();

  return {
    el: root,
    wm,
    destroy() {
      hideFolderTip();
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
  resetPage(): void;
}

type QuickSettingsSubView = 'main' | 'wifi' | 'bluetooth' | 'accessibility';

interface WifiNetworkEntry {
  ssid: string;
  signal: 2 | 3;
  security: string;
  band: string;
  protocol: string;
  ip: string;
}

const WIFI_NETWORKS: readonly WifiNetworkEntry[] = [
  { ssid: DEFAULT_WIFI_NETWORK, signal: 3, security: 'WPA3-Personal', band: '5 GHz', protocol: 'Wi-Fi 6E (802.11ax)', ip: '192.168.1.42' },
  { ssid: 'Redmi Note 12', signal: 3, security: 'WPA2-Personal', band: '2.4 GHz', protocol: 'Wi-Fi 5 (802.11ac)', ip: '192.168.43.108' },
  { ssid: 'PLDTHOMEFIBRJk49M', signal: 2, security: 'WPA2-Personal', band: '5 GHz', protocol: 'Wi-Fi 5 (802.11ac)', ip: '192.168.1.115' },
];

type A11ySettingKey = 'magnifier' | 'narrator' | 'colorFilters' | 'liveCaptions' | 'monoAudio' | 'voiceAccess' | 'stickyKeys';

function createQsSwitch(label: string, onToggle: () => void): HTMLButtonElement {
  return h(
    'button',
    {
      class: 'w11-qs-switch',
      type: 'button',
      role: 'switch',
      'aria-checked': 'false',
      'aria-label': label,
      onclick: (e: Event) => {
        e.stopPropagation();
        onToggle();
      },
    },
    h('span', { class: 'w11-qs-switch-knob' }),
  );
}

function buildQuickSettings(openSettings: (page?: string) => void): QuickSettingsEl {
  let page = 0;
  let subView: QuickSettingsSubView = 'main';
  let lastWifiNetwork = winPelSettings.get().wifiNetwork || DEFAULT_WIFI_NETWORK;
  const timers: number[] = [];

  const clearTimers = () => {
    while (timers.length) window.clearTimeout(timers.pop());
  };

  const setSwitchState = (sw: HTMLButtonElement, on: boolean) => {
    sw.classList.toggle('on', on);
    sw.setAttribute('aria-checked', String(on));
  };

  const singleTile = (icon: string, label: string, onClick: () => void, withChevron = false) => {
    const lbl = h('span', { class: 'w11-qs-tile-lbl' }, label);
    const btn = h(
      'button',
      { class: 'w11-qs-tile-btn', type: 'button', onclick: onClick },
      h('span', { class: 'w11-qs-ico', html: icon }),
      withChevron ? h('span', { class: 'w11-qs-chev inline', html: winIcons.chevronRight }) : null,
    );
    const wrap = h('div', { class: 'w11-qs-tile' }, btn, lbl);
    return { wrap, btn, lbl };
  };

  const splitTile = (icon: string, label: string, onToggle: () => void, onMore: () => void, moreLabel: string) => {
    const lbl = h('span', { class: 'w11-qs-tile-lbl' }, label);
    const mainBtn = h(
      'button',
      { class: 'w11-qs-split-main', type: 'button', 'aria-label': label, onclick: onToggle },
      h('span', { class: 'w11-qs-ico', html: icon }),
    );
    const moreBtn = h(
      'button',
      { class: 'w11-qs-split-more', type: 'button', title: moreLabel, 'aria-label': moreLabel, onclick: onMore },
      h('span', { class: 'w11-qs-chev', html: winIcons.chevronRight }),
    );
    const pill = h('div', { class: 'w11-qs-tile-btn w11-qs-split' }, mainBtn, moreBtn);
    const wrap = h('div', { class: 'w11-qs-tile' }, pill, lbl);
    return { wrap, mainBtn, moreBtn, lbl };
  };

  let setSubView: (view: QuickSettingsSubView) => void = () => {};

  const wifiTile = splitTile(
    winIcons.wifi,
    DEFAULT_WIFI_NETWORK,
    () => {
      const s = winPelSettings.get();
      const next = !(s.wifi && !s.airplaneMode);
      winPelSettings.update(
        next
          ? { wifi: true, airplaneMode: false, wifiNetwork: s.wifiNetwork || lastWifiNetwork }
          : { wifi: false },
      );
    },
    () => setSubView('wifi'),
    'Manage Wi-Fi connections',
  );

  const btTile = splitTile(
    winIcons.bluetooth,
    'Bluetooth',
    () => {
      const s = winPelSettings.get();
      const next = !(s.bluetooth && !s.airplaneMode);
      winPelSettings.update({ bluetooth: next, ...(next ? { airplaneMode: false } : {}) });
    },
    () => setSubView('bluetooth'),
    'Manage Bluetooth devices',
  );

  const airplaneTile = singleTile(winIcons.airplane, 'Airplane mode', () => {
    const s = winPelSettings.get();
    const next = !s.airplaneMode;
    winPelSettings.update(
      next
        ? { airplaneMode: true, wifi: false, bluetooth: false }
        : { airplaneMode: false, wifi: true, wifiNetwork: s.wifiNetwork || lastWifiNetwork },
    );
  });

  const nightTile = singleTile(winIcons.nightLight, 'Night light', () =>
    winPelSettings.update({ nightLight: !winPelSettings.get().nightLight }),
  );

  const accessTile = singleTile(winIcons.accessibility, 'Accessibility', () => setSubView('accessibility'), true);

  const captionsTile = singleTile(winIcons.liveCaptions, 'Live captions', () =>
    winPelSettings.update({ liveCaptions: !winPelSettings.get().liveCaptions }),
  );

  const themeTile = singleTile(winIcons.moon, 'Dark mode', () =>
    winPelSettings.setTheme(winPelSettings.get().theme === 'dark' ? 'light' : 'dark'),
  );

  const saverTile = singleTile(winIcons.batterySaver, 'Energy saver', () =>
    winPelSettings.update({ batterySaver: !winPelSettings.get().batterySaver }),
  );

  const page0 = h(
    'div',
    { class: 'w11-qs-grid' },
    wifiTile.wrap,
    btTile.wrap,
    airplaneTile.wrap,
    nightTile.wrap,
    accessTile.wrap,
    captionsTile.wrap,
  );

  const page1 = h('div', { class: 'w11-qs-grid', hidden: true }, themeTile.wrap, saverTile.wrap);

  const dot0 = h('span', { class: 'w11-qs-dot active' });
  const dot1 = h('span', { class: 'w11-qs-dot' });
  const pagerArrow = h('span', { class: 'w11-qs-pager-arrow' }, '▾');

  const setPage = (next: number) => {
    page = next === 0 ? 0 : 1;
    page0.hidden = page !== 0;
    page1.hidden = page !== 1;
    dot0.classList.toggle('active', page === 0);
    dot1.classList.toggle('active', page === 1);
    pagerArrow.textContent = page === 0 ? '▾' : '▴';
  };

  const pagerBtn = h(
    'button',
    {
      class: 'w11-qs-pager',
      type: 'button',
      title: 'More quick settings',
      'aria-label': 'Switch quick settings page',
      onclick: () => setPage(page === 0 ? 1 : 0),
    },
    dot0,
    dot1,
    pagerArrow,
  );

  const topArea = h('div', { class: 'w11-qs-top' }, page0, page1, pagerBtn);
  topArea.addEventListener(
    'wheel',
    (e) => {
      if (Math.abs(e.deltaY) < 4) return;
      e.preventDefault();
      setPage(e.deltaY > 0 ? 1 : 0);
    },
    { passive: false },
  );

  const setSliderFill = (input: HTMLInputElement, val: number, min: number, max: number) => {
    const pct = Math.max(0, Math.min(100, ((val - min) / (max - min)) * 100));
    input.style.setProperty('--val', `${pct}%`);
  };

  const brightSlider = h('input', { class: 'w11-slider', type: 'range', min: '35', max: '100', 'aria-label': 'Brightness' });
  brightSlider.addEventListener('input', () => {
    const v = Number(brightSlider.value);
    setSliderFill(brightSlider, v, 35, 100);
    winPelSettings.update({ brightness: v });
  });

  const volMuteBtn = h('button', {
    class: 'w11-qs-s-btn',
    type: 'button',
    title: 'Mute / Unmute',
    'aria-label': 'Toggle mute',
    html: winIcons.volume,
    onclick: () => {
      const s = winPelSettings.get();
      if (s.muted || s.volume === 0) {
        winPelSettings.update({ muted: false, volume: s.volume === 0 ? 50 : s.volume });
      } else {
        winPelSettings.update({ muted: true });
      }
    },
  });

  const volSlider = h('input', { class: 'w11-slider', type: 'range', min: '0', max: '100', 'aria-label': 'Volume' });
  volSlider.addEventListener('input', () => {
    const v = Number(volSlider.value);
    setSliderFill(volSlider, v, 0, 100);
    winPelSettings.update({ volume: v, muted: v === 0 });
  });

  const mixerBtn = h(
    'button',
    {
      class: 'w11-qs-mixer-btn',
      type: 'button',
      title: 'Select a sound output',
      'aria-label': 'Sound output and volume mixer',
      onclick: () => openSettings('system'),
    },
    h('span', { class: 'w11-qs-mixer-ico', html: winIcons.soundMixer }),
    h('span', { class: 'w11-qs-mixer-chev', html: winIcons.chevronRight }),
  );

  const batPctEl = h('span', {}, '35%');
  if (typeof navigator !== 'undefined' && 'getBattery' in navigator) {
    const getBat = (navigator as Navigator & { getBattery?: () => Promise<{ level: number }> }).getBattery;
    getBat?.()
      .then((bat) => {
        if (typeof bat?.level === 'number' && Number.isFinite(bat.level)) {
          batPctEl.textContent = `${Math.round(bat.level * 100)}%`;
        }
      })
      .catch(() => { });
  }

  const mainView = h(
    'div',
    { class: 'w11-qs-main' },
    topArea,
    h(
      'div',
      { class: 'w11-qs-sliders' },
      h(
        'div',
        { class: 'w11-qs-slider-row' },
        h('span', { class: 'w11-qs-s-ico', html: winIcons.sun }),
        brightSlider,
        h('span', { class: 'w11-qs-s-spacer', 'aria-hidden': 'true' }),
      ),
      h('div', { class: 'w11-qs-slider-row' }, volMuteBtn, volSlider, mixerBtn),
    ),
    h(
      'div',
      { class: 'w11-qs-footer' },
      h('span', { class: 'w11-qs-bat' }, h('span', { class: 'w11-qs-bat-ico', html: winIcons.battery }), batPctEl),
      h('button', {
        class: 'w11-icon-btn w11-qs-settings-btn',
        type: 'button',
        title: 'All settings',
        'aria-label': 'Open settings',
        html: winIcons.settingsGlyph,
        onclick: () => openSettings('personalization'),
      }),
    ),
  );

  const makeBackBtn = () =>
    h('button', {
      class: 'w11-qs-back-btn',
      type: 'button',
      title: 'Back',
      'aria-label': 'Back to quick settings',
      html: winIcons.back,
      onclick: () => setSubView('main'),
    });

  let selectedSsid = winPelSettings.get().wifiNetwork || DEFAULT_WIFI_NETWORK;
  let connectingSsid: string | null = null;
  let infoOpenSsid: string | null = null;
  let wifiScanning = false;

  const wifiSwitch = createQsSwitch('Wi-Fi', () => {
    const s = winPelSettings.get();
    const next = !(s.wifi && !s.airplaneMode);
    if (next) {
      infoOpenSsid = null;
      winPelSettings.update({ wifi: true, airplaneMode: false, wifiNetwork: s.wifiNetwork || lastWifiNetwork });
      triggerWifiScan();
    } else {
      connectingSsid = null;
      infoOpenSsid = null;
      wifiScanning = false;
      winPelSettings.update({ wifi: false });
    }
  });

  const wifiProgress = h('div', { class: 'w11-qs-progress', hidden: true }, h('span', { class: 'w11-qs-progress-bar' }));
  const wifiNetList = h('div', { class: 'w11-qs-net-list' });

  const wifiTurnOnSelect = h(
    'select',
    { class: 'w11-qs-select', 'aria-label': 'Turn Wi-Fi back on' },
    h('option', { value: 'manual' }, 'Manually'),
    h('option', { value: '1h' }, 'In 1 hour'),
    h('option', { value: '4h' }, 'In 4 hours'),
    h('option', { value: '1d' }, 'In 1 day'),
  );

  const wifiOffBody = h(
    'div',
    { class: 'w11-qs-off-body', hidden: true },
    h('h3', { class: 'w11-qs-off-title' }, 'Wi-Fi is off'),
    h('p', { class: 'w11-qs-off-desc' }, 'Turn on Wi-Fi to connect to an available Wi-Fi network.'),
    h('label', { class: 'w11-qs-off-label' }, 'Turn Wi-Fi back on'),
    h(
      'div',
      { class: 'w11-qs-select-wrap' },
      wifiTurnOnSelect,
      h('span', { class: 'w11-qs-select-chev', html: winIcons.chevronDown }),
    ),
  );

  const wifiSpeedBtn = h('button', {
    class: 'w11-qs-footer-ico-btn',
    type: 'button',
    title: 'Perform speed test',
    'aria-label': 'Perform speed test',
    html: winIcons.speedTest,
    onclick: () => openSettings('network:speedtest'),
  });

  const wifiRefreshBtn = h('button', {
    class: 'w11-qs-footer-ico-btn',
    type: 'button',
    title: 'Refresh',
    'aria-label': 'Refresh Wi-Fi networks',
    html: winIcons.refresh,
    onclick: () => triggerWifiScan(),
  });

  const triggerWifiScan = () => {
    const s = winPelSettings.get();
    if (!s.wifi || s.airplaneMode) return;
    wifiScanning = true;
    wifiProgress.hidden = false;
    timers.push(
      window.setTimeout(() => {
        wifiScanning = false;
        wifiProgress.hidden = !connectingSsid;
      }, 650),
    );
  };

  const renderWifiList = (s: WinPelSettings) => {
    const connectedSsid = s.wifi && !s.airplaneMode ? s.wifiNetwork : '';
    const rows: HTMLElement[] = [];

    for (const net of WIFI_NETWORKS) {
      const isConnected = connectedSsid === net.ssid;
      const isConnecting = connectingSsid === net.ssid;
      const isSelected = selectedSsid === net.ssid;
      const iconHtml = net.signal === 3 ? winIcons.wifiLockFull : winIcons.wifiLockMed;

      const infoBtn = isConnected
        ? h('button', {
            class: `w11-qs-info-btn ${infoOpenSsid === net.ssid ? 'active' : ''}`.trim(),
            type: 'button',
            title: 'Network properties',
            'aria-label': `Properties for ${net.ssid}`,
            html: winIcons.infoCircle,
            onclick: (e: Event) => {
              e.stopPropagation();
              infoOpenSsid = infoOpenSsid === net.ssid ? null : net.ssid;
              renderWifiList(winPelSettings.get());
            },
          })
        : null;

      const subText = isConnecting ? 'Connecting...' : isConnected ? 'Connected, secured' : '';

      const actionRow = isSelected
        ? h(
            'div',
            { class: 'w11-qs-net-actions' },
            h(
              'button',
              {
                class: 'w11-qs-action-btn',
                type: 'button',
                disabled: isConnecting,
                onclick: (e: Event) => {
                  e.stopPropagation();
                  if (isConnected) {
                    infoOpenSsid = null;
                    winPelSettings.update({ wifiNetwork: '' });
                  } else {
                    connectingSsid = net.ssid;
                    wifiProgress.hidden = false;
                    renderWifiList(winPelSettings.get());
                    timers.push(
                      window.setTimeout(() => {
                        connectingSsid = null;
                        lastWifiNetwork = net.ssid;
                        selectedSsid = net.ssid;
                        wifiProgress.hidden = !wifiScanning;
                        winPelSettings.update({ wifi: true, airplaneMode: false, wifiNetwork: net.ssid });
                      }, 480),
                    );
                  }
                },
              },
              isConnected ? 'Disconnect' : isConnecting ? 'Connecting...' : 'Connect',
            ),
          )
        : null;

      const detailsBox =
        isConnected && infoOpenSsid === net.ssid
          ? h(
              'div',
              { class: 'w11-qs-net-props' },
              h('div', {}, h('span', {}, 'Protocol'), h('strong', {}, net.protocol)),
              h('div', {}, h('span', {}, 'Security'), h('strong', {}, net.security)),
              h('div', {}, h('span', {}, 'Band'), h('strong', {}, net.band)),
              h('div', {}, h('span', {}, 'IPv4'), h('strong', {}, net.ip)),
            )
          : null;

      const card = h(
        'div',
        {
          class: `w11-qs-net-card ${isSelected ? 'selected' : ''}`.trim(),
          role: 'button',
          tabindex: '0',
          onclick: () => {
            if (selectedSsid === net.ssid) return;
            selectedSsid = net.ssid;
            infoOpenSsid = null;
            renderWifiList(winPelSettings.get());
          },
          onkeydown: (e: KeyboardEvent) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              selectedSsid = net.ssid;
              renderWifiList(winPelSettings.get());
            }
          },
        },
        h(
          'div',
          { class: 'w11-qs-net-head' },
          h('span', { class: 'w11-qs-net-ico', html: iconHtml }),
          h(
            'div',
            { class: 'w11-qs-net-meta' },
            h('span', { class: 'w11-qs-net-name' }, net.ssid),
            subText ? h('span', { class: 'w11-qs-net-sub' }, subText) : null,
          ),
          infoBtn,
        ),
        detailsBox,
        actionRow,
      );
      rows.push(card);
    }

    wifiNetList.replaceChildren(...rows);
  };

  const wifiSubView = h(
    'div',
    { class: 'w11-qs-sub', hidden: true },
    h(
      'div',
      { class: 'w11-qs-sub-header' },
      makeBackBtn(),
      h('span', { class: 'w11-qs-sub-title' }, 'Wi-Fi'),
      wifiSwitch,
    ),
    wifiProgress,
    h('div', { class: 'w11-qs-sub-body w11-qs-wifi-body' }, wifiNetList, wifiOffBody),
    h(
      'div',
      { class: 'w11-qs-sub-footer' },
      h(
        'button',
        { class: 'w11-qs-footer-link', type: 'button', onclick: () => openSettings('network') },
        'More Wi-Fi settings',
      ),
      h('div', { class: 'w11-qs-footer-actions' }, wifiSpeedBtn, wifiRefreshBtn),
    ),
  );

  const btSwitch = createQsSwitch('Bluetooth', () => {
    const s = winPelSettings.get();
    const next = !(s.bluetooth && !s.airplaneMode);
    btTroubleStatus.textContent = '';
    btTroubleStatus.hidden = true;
    winPelSettings.update({ bluetooth: next, ...(next ? { airplaneMode: false } : {}) });
  });

  const btProgress = h('div', { class: 'w11-qs-progress', hidden: true }, h('span', { class: 'w11-qs-progress-bar' }));
  const btTroubleStatus = h('p', { class: 'w11-qs-bt-status', hidden: true });

  const btOffBody = h(
    'div',
    { class: 'w11-qs-off-body', hidden: true },
    h('h3', { class: 'w11-qs-off-title' }, 'Bluetooth is off'),
    h(
      'p',
      { class: 'w11-qs-off-desc' },
      'Connect to nearby Bluetooth devices by turning on your Bluetooth using the toggle above.',
    ),
  );

  const btDeviceRows = [0, 1, 2].map(() => {
    const sub = h('span', { class: 'w11-qs-bt-dev-sub', hidden: true });
    const row = h(
      'button',
      {
        class: 'w11-qs-bt-row',
        type: 'button',
        onclick: () => {
          sub.textContent = 'Connecting...';
          sub.hidden = false;
          timers.push(
            window.setTimeout(() => {
              sub.textContent = "Couldn't connect. Make sure the device is in pairing mode.";
            }, 620),
          );
        },
      },
      h('span', { class: 'w11-qs-bt-ico', html: winIcons.btDevice }),
      h('span', { class: 'w11-qs-bt-dev-meta' }, h('span', {}, 'Unknown device'), sub),
    );
    return { row, sub };
  });

  const btOnBody = h(
    'div',
    { class: 'w11-qs-bt-body', hidden: true },
    h('h4', { class: 'w11-qs-bt-heading' }, 'New devices'),
    h('div', { class: 'w11-qs-bt-list' }, ...btDeviceRows.map((d) => d.row)),
    h(
      'button',
      {
        class: 'w11-qs-link-btn',
        type: 'button',
        onclick: () => {
          btTroubleStatus.textContent = 'Checking Bluetooth radio...';
          btTroubleStatus.hidden = false;
          timers.push(
            window.setTimeout(() => {
              btTroubleStatus.textContent = 'Bluetooth adapter is working properly. Ensure your device is discoverable.';
            }, 520),
          );
        },
      },
      'Troubleshoot Bluetooth connections',
    ),
    btTroubleStatus,
  );

  const btSubView = h(
    'div',
    { class: 'w11-qs-sub', hidden: true },
    h(
      'div',
      { class: 'w11-qs-sub-header' },
      makeBackBtn(),
      h('span', { class: 'w11-qs-sub-title' }, 'Bluetooth'),
      btSwitch,
    ),
    btProgress,
    h('div', { class: 'w11-qs-sub-body' }, btOffBody, btOnBody),
    h(
      'div',
      { class: 'w11-qs-sub-footer' },
      h(
        'button',
        { class: 'w11-qs-footer-link', type: 'button', onclick: () => openSettings('system') },
        'More Bluetooth settings',
      ),
    ),
  );

  const a11yControls = new Map<A11ySettingKey, { sw: HTMLButtonElement; stateEl: HTMLElement }>();

  const makeA11yRow = (key: A11ySettingKey, icon: string, title: string, desc: string) => {
    const stateEl = h('span', { class: 'w11-qs-a11y-state' }, 'Off');
    const toggle = () => {
      const cur = winPelSettings.get()[key];
      winPelSettings.update({ [key]: !cur } as Partial<WinPelSettings>);
    };
    const sw = createQsSwitch(title, toggle);
    a11yControls.set(key, { sw, stateEl });
    return h(
      'div',
      {
        class: 'w11-qs-a11y-row',
        onclick: toggle,
      },
      h('span', { class: 'w11-qs-a11y-ico', html: icon }),
      h(
        'div',
        { class: 'w11-qs-a11y-meta' },
        h('span', { class: 'w11-qs-a11y-title' }, title),
        h('span', { class: 'w11-qs-a11y-desc' }, desc),
      ),
      h('div', { class: 'w11-qs-a11y-ctl' }, stateEl, sw),
    );
  };

  const accessScroll = h(
    'div',
    { class: 'w11-qs-sub-scroll scroll' },
    h(
      'div',
      { class: 'w11-qs-a11y-group' },
      h('h4', { class: 'w11-qs-a11y-heading' }, 'Vision'),
      makeA11yRow('magnifier', winIcons.magnifier, 'Magnifier', 'See words and images better'),
      makeA11yRow('narrator', winIcons.narrator, 'Narrator', 'Your built-in screen reader'),
      makeA11yRow('colorFilters', winIcons.colorFilters, 'Color filters', 'Distinguish among colors easily'),
    ),
    h(
      'div',
      { class: 'w11-qs-a11y-group' },
      h('h4', { class: 'w11-qs-a11y-heading' }, 'Hearing'),
      makeA11yRow('liveCaptions', winIcons.liveCaptions, 'Live captions', 'Real time audio transcription'),
      makeA11yRow('monoAudio', winIcons.volume, 'Mono audio', 'Combine left and right audio channels'),
    ),
    h(
      'div',
      { class: 'w11-qs-a11y-group' },
      h('h4', { class: 'w11-qs-a11y-heading' }, 'Motor and Mobility'),
      makeA11yRow('voiceAccess', winIcons.voiceAccess, 'Voice access', 'Interact with your PC using voice'),
      makeA11yRow('stickyKeys', winIcons.stickyKeys, 'Sticky keys', 'Use shortcuts one key at a time'),
    ),
  );

  const accessSubView = h(
    'div',
    { class: 'w11-qs-sub', hidden: true },
    h(
      'div',
      { class: 'w11-qs-sub-header' },
      makeBackBtn(),
      h('span', { class: 'w11-qs-sub-title' }, 'Accessibility'),
    ),
    accessScroll,
    h(
      'div',
      { class: 'w11-qs-sub-footer' },
      h(
        'button',
        { class: 'w11-qs-footer-link', type: 'button', onclick: () => openSettings('system') },
        'More Accessibility settings',
      ),
    ),
  );

  setSubView = (view: QuickSettingsSubView) => {
    subView = view;
    mainView.hidden = view !== 'main';
    wifiSubView.hidden = view !== 'wifi';
    btSubView.hidden = view !== 'bluetooth';
    accessSubView.hidden = view !== 'accessibility';
    if (view === 'wifi') {
      const s = winPelSettings.get();
      if (s.wifiNetwork) selectedSsid = s.wifiNetwork;
      renderWifiList(s);
    }
    if (view === 'bluetooth') {
      btTroubleStatus.hidden = true;
      for (const d of btDeviceRows) d.sub.hidden = true;
    }
    if (view === 'accessibility') {
      accessScroll.scrollTop = 0;
    }
  };

  const el = Object.assign(
    h(
      'div',
      { class: 'w11-flyout w11-qs-flyout', role: 'dialog', 'aria-label': 'Quick settings', hidden: true },
      mainView,
      wifiSubView,
      btSubView,
      accessSubView,
    ),
    {
      resetPage() {
        clearTimers();
        connectingSsid = null;
        wifiScanning = false;
        infoOpenSsid = null;
        wifiProgress.hidden = true;
        setPage(0);
        setSubView('main');
      },
      sync(s: WinPelSettings) {
        if (s.wifiNetwork) lastWifiNetwork = s.wifiNetwork;
        const wifiOn = s.wifi && !s.airplaneMode;
        const btOn = s.bluetooth && !s.airplaneMode;

        wifiTile.wrap.classList.toggle('on', wifiOn);
        wifiTile.lbl.textContent = wifiOn ? s.wifiNetwork || 'Wi-Fi' : 'Wi-Fi';
        btTile.wrap.classList.toggle('on', btOn);
        airplaneTile.wrap.classList.toggle('on', s.airplaneMode);
        nightTile.wrap.classList.toggle('on', s.nightLight);
        captionsTile.wrap.classList.toggle('on', s.liveCaptions);
        themeTile.wrap.classList.toggle('on', s.theme === 'dark');
        saverTile.wrap.classList.toggle('on', s.batterySaver);

        brightSlider.value = String(s.brightness);
        setSliderFill(brightSlider, s.brightness, 35, 100);

        const isMuted = s.muted || s.volume === 0;
        volMuteBtn.innerHTML = isMuted ? winIcons.volumeMute : winIcons.volume;
        volSlider.value = String(s.volume);
        setSliderFill(volSlider, s.volume, 0, 100);

        setSwitchState(wifiSwitch, wifiOn);
        wifiNetList.hidden = !wifiOn;
        wifiOffBody.hidden = wifiOn;
        wifiSpeedBtn.disabled = !wifiOn;
        wifiRefreshBtn.disabled = !wifiOn;
        if (!wifiOn) wifiProgress.hidden = true;
        if (wifiOn && subView === 'wifi') renderWifiList(s);

        setSwitchState(btSwitch, btOn);
        btProgress.hidden = !btOn;
        btOffBody.hidden = btOn;
        btOnBody.hidden = !btOn;

        for (const [key, ctl] of a11yControls) {
          const on = Boolean(s[key]);
          ctl.stateEl.textContent = on ? 'On' : 'Off';
          setSwitchState(ctl.sw, on);
        }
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
