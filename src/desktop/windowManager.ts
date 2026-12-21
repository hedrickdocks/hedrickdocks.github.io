import type { FsNode, VFS } from '../fs/vfs';
import { fromHTML, h, isMobile } from '../utils/dom';
import { icons } from './icons';

export interface SessionActions {
  logout(): void;
  reboot(): void;
  shutdown(): void;
}

export interface AppContext {
  wm: WindowManager;
  fs: VFS;
  session: SessionActions;
  setTitle(title: string): void;
  close(): void;
}

export interface AppInstance {
  el: HTMLElement;
  title?: string;
  reopen?(arg?: string): void;
  onFocus?(): void;
  onClose?(): void;
}

export interface AppDefinition {
  id: string;
  name: string;
  icon: string;
  width?: number;
  height?: number;
  multi?: boolean;
  hidden?: boolean;
  create(ctx: AppContext, arg?: string): AppInstance;
}

interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Snap = 'max' | 'left' | 'right' | 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right' | null;

const ALL_SNAPS: readonly Exclude<Snap, null>[] = [
  'max',
  'left',
  'right',
  'top-left',
  'top-right',
  'bottom-left',
  'bottom-right',
];

export interface CaptionIcons {
  minimize: string;
  maximize: string;
  restore: string;
  close: string;
}

export interface WindowManagerOptions {
  captionIcons?: CaptionIcons;
  snapLayouts?: boolean;
  openFile?: (path: string, node: FsNode) => boolean;
}

export interface WindowState {
  id: string;
  app: AppDefinition;
  el: HTMLElement;
  titleEl: HTMLElement;
  instance: AppInstance;
  rect: Rect;
  snap: Snap;
  minimized: boolean;
  alwaysOnTop: boolean;
}

const MIN_W = 320;
const MIN_H = 200;

export class WindowManager {
  readonly layer: HTMLElement;
  private readonly preview: HTMLElement;
  private readonly winMenu: HTMLElement;
  private readonly apps = new Map<string, AppDefinition>();
  private readonly windows = new Map<string, WindowState>();
  private readonly listeners = new Set<() => void>();
  private z = 10;
  private seq = 0;
  private cascade = 0;
  activeId: string | null = null;
  private readonly onDocPointerDown: (e: PointerEvent) => void;
  private readonly onDocKeyDown: (e: KeyboardEvent) => void;

  private readonly captionIcons: CaptionIcons;

  constructor(
    private readonly fs: VFS,
    private readonly session: SessionActions,
    private readonly opts: WindowManagerOptions = {},
  ) {
    this.captionIcons = opts.captionIcons ?? {
      minimize: icons.minimize,
      maximize: icons.maximize,
      restore: icons.restore,
      close: icons.close,
    };
    this.preview = h('div', { class: 'snap-preview', hidden: true });
    this.winMenu = h('div', { class: 'popup-menu win-context-menu', role: 'menu', hidden: true });
    this.layer = h('div', { class: 'windows-layer' }, this.preview, this.winMenu);
    this.layer.addEventListener('pointerdown', (e) => {
      if (e.target === this.layer) this.blurAll();
    });

    this.onDocPointerDown = (e) => {
      if (!(e.target instanceof Element) || !e.target.closest('.win-context-menu')) {
        this.hideWindowMenu();
      }
    };
    this.onDocKeyDown = (e) => {
      if (e.key === 'Escape') this.hideWindowMenu();
    };
    document.addEventListener('pointerdown', this.onDocPointerDown);
    document.addEventListener('keydown', this.onDocKeyDown);
  }

  register(...apps: AppDefinition[]): void {
    for (const a of apps) this.apps.set(a.id, a);
  }

  get appList(): AppDefinition[] {
    return [...this.apps.values()];
  }

  getApp(id: string): AppDefinition | undefined {
    return this.apps.get(id);
  }

  get windowList(): WindowState[] {
    return [...this.windows.values()];
  }

  windowsOf(appId: string): WindowState[] {
    return [...this.windows.values()].filter((w) => w.app.id === appId);
  }

  get activeApp(): AppDefinition | null {
    return this.activeId ? (this.windows.get(this.activeId)?.app ?? null) : null;
  }

  onChange(fn: () => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(): void {
    for (const fn of this.listeners) fn();
  }

  open(appId: string, arg?: string): WindowState | null {
    const app = this.apps.get(appId);
    if (!app) return null;

    if (!app.multi) {
      const existing = this.windowsOf(appId)[0];
      if (existing) {
        if (arg !== undefined) existing.instance.reopen?.(arg);
        this.restore(existing.id);
        return existing;
      }
    }

    const id = `win-${++this.seq}`;
    const titleEl = h('div', { class: 'win-title' }, app.name);
    const ctx: AppContext = {
      wm: this,
      fs: this.fs,
      session: this.session,
      setTitle: (t) => {
        titleEl.textContent = t;
        el.setAttribute('aria-label', t);
        this.emit();
      },
      close: () => this.close(id),
    };

    const button = (cls: string, icon: string, label: string, fn: () => void) =>
      h('button', {
        class: `win-btn ${cls}`,
        type: 'button',
        'aria-label': label,
        title: label,
        html: icon,
        onclick: (e: Event) => {
          e.stopPropagation();
          fn();
        },
      });

    const pinBadge = h('span', { class: 'win-pin-badge', title: 'Always on Top', html: icons.pin });
    const maxBtn = button('win-max', this.captionIcons.maximize, 'Maximize', () => this.toggleMaximize(id));
    let maxControl: HTMLElement = maxBtn;
    if (this.opts.snapLayouts && !isMobile()) {
      maxControl = this.buildSnapLayoutControl(id, maxBtn);
    }
    const header = h(
      'header',
      { class: 'win-header' },
      h('div', { class: 'win-app-icon', html: app.icon }),
      titleEl,
      pinBadge,
      h(
        'div',
        { class: 'win-controls' },
        button('win-min', this.captionIcons.minimize, 'Minimize', () => this.minimize(id)),
        maxControl,
        button('win-close', this.captionIcons.close, 'Close', () => this.close(id)),
      ),
    );
    const body = h('div', { class: 'win-body' });
    const el = h('section', { class: 'window opening', role: 'dialog', 'aria-label': app.name, 'data-app': app.id }, header, body);
    for (const dir of ['n', 'e', 's', 'w', 'ne', 'nw', 'se', 'sw']) {
      el.append(h('div', { class: `win-resize r-${dir}`, 'data-dir': dir }));
    }

    const instance = app.create(ctx, arg);
    body.append(instance.el);
    if (instance.title) titleEl.textContent = instance.title;

    const rect = this.initialRect(app);
    const win: WindowState = {
      id,
      app,
      el,
      titleEl,
      instance,
      rect,
      snap: null,
      minimized: false,
      alwaysOnTop: false,
    };
    this.windows.set(id, win);
    this.layer.append(el);
    this.applyRect(win);
    if (isMobile()) this.setSnap(win, 'max');

    this.bindWindow(win, header);
    el.addEventListener('animationend', () => el.classList.remove('opening'), { once: true });
    this.focus(id);
    return win;
  }

  close(id: string): void {
    const win = this.windows.get(id);
    if (!win) return;
    this.hideWindowMenu();
    win.instance.onClose?.();
    win.el.classList.add('closing');
    this.windows.delete(id);
    const remove = () => win.el.remove();
    win.el.addEventListener('animationend', remove, { once: true });
    setTimeout(remove, 250);
    if (this.activeId === id) {
      this.activeId = null;
      const next = this.topWindow();
      if (next) this.focus(next.id);
    }
    this.emit();
  }

  closeAll(): void {
    for (const id of [...this.windows.keys()]) this.close(id);
    document.removeEventListener('pointerdown', this.onDocPointerDown);
    document.removeEventListener('keydown', this.onDocKeyDown);
  }

  openFile(path: string, node: FsNode): boolean {
    if (this.opts.openFile) return this.opts.openFile(path, node);
    if (node.type === 'dir') return !!this.open('files', path);
    if (node.kind === 'pdf') return !!this.open('resume');
    return !!this.open('text', path);
  }

  focus(id: string): void {
    const win = this.windows.get(id);
    if (!win) return;
    const base = win.alwaysOnTop ? 1000 : 0;
    win.el.style.zIndex = String(base + ++this.z);
    for (const w of this.windows.values()) w.el.classList.toggle('active', w.id === id);
    this.activeId = id;
    win.instance.onFocus?.();
    this.emit();
  }

  blurAll(): void {
    for (const w of this.windows.values()) w.el.classList.remove('active');
    this.activeId = null;
    this.emit();
  }

  minimize(id: string): void {
    const win = this.windows.get(id);
    if (!win) return;
    win.minimized = true;
    win.el.classList.add('minimized');
    win.el.classList.remove('active');
    if (this.activeId === id) {
      this.activeId = null;
      const next = this.topWindow();
      if (next) this.focus(next.id);
    }
    this.emit();
  }

  restore(id: string): void {
    const win = this.windows.get(id);
    if (!win) return;
    win.minimized = false;
    win.el.classList.remove('minimized');
    this.focus(id);
  }

  toggleMaximize(id: string): void {
    const win = this.windows.get(id);
    if (!win) return;
    if (isMobile()) return;
    this.setSnap(win, win.snap ? null : 'max');
  }

  snapWindow(id: string, snap: Snap): void {
    const win = this.windows.get(id);
    if (!win || isMobile()) return;
    this.setSnap(win, snap);
    this.focus(id);
  }

  toggleAlwaysOnTop(id: string): void {
    const win = this.windows.get(id);
    if (!win) return;
    win.alwaysOnTop = !win.alwaysOnTop;
    win.el.classList.toggle('always-on-top', win.alwaysOnTop);
    this.focus(id);
  }

  lowerWindow(id: string): void {
    const win = this.windows.get(id);
    if (!win) return;
    win.el.style.zIndex = String(win.alwaysOnTop ? 1001 : 5);
    win.el.classList.remove('active');
    if (this.activeId === id) {
      this.activeId = null;
      const next = this.topWindow();
      if (next && next.id !== id) this.focus(next.id);
    }
    this.emit();
  }

  activateApp(appId: string): void {
    const wins = this.windowsOf(appId);
    if (!wins.length) {
      this.open(appId);
      return;
    }
    const top = wins.reduce((a, b) => (Number(a.el.style.zIndex) > Number(b.el.style.zIndex) ? a : b));
    if (top.id === this.activeId && !top.minimized) this.minimize(top.id);
    else this.restore(top.id);
  }

  private topWindow(): WindowState | undefined {
    return [...this.windows.values()]
      .filter((w) => !w.minimized)
      .sort((a, b) => Number(b.el.style.zIndex) - Number(a.el.style.zIndex))[0];
  }

  private hideWindowMenu(): void {
    this.winMenu.hidden = true;
  }

  private showWindowMenu(win: WindowState, clientX: number, clientY: number): void {
    const item = (label: string, fn: () => void, checked = false) =>
      h(
        'button',
        {
          class: 'menu-item',
          role: 'menuitem',
          type: 'button',
          onclick: () => {
            this.hideWindowMenu();
            fn();
          },
        },
        h('span', { class: 'menu-icon', html: checked ? icons.check : '' }),
        label,
      );

    this.winMenu.replaceChildren(
      item('Minimize', () => this.minimize(win.id)),
      item(win.snap === 'max' ? 'Unmaximize' : 'Maximize', () => this.toggleMaximize(win.id)),
      item('Always on Top', () => this.toggleAlwaysOnTop(win.id), win.alwaysOnTop),
      h('div', { class: 'menu-sep' }),
      item('Tile Left', () => this.snapWindow(win.id, 'left'), win.snap === 'left'),
      item('Tile Right', () => this.snapWindow(win.id, 'right'), win.snap === 'right'),
      h('div', { class: 'menu-sep' }),
      item('Close', () => this.close(win.id)),
    );

    this.winMenu.hidden = false;
    const { innerWidth: vw, innerHeight: vh } = window;
    this.winMenu.style.left = `${Math.min(clientX, vw - 220)}px`;
    this.winMenu.style.top = `${Math.min(clientY, vh - 270)}px`;
  }

  private bounds(): { w: number; h: number } {
    const r = this.layer.getBoundingClientRect();
    return { w: r.width || window.innerWidth, h: r.height || window.innerHeight };
  }

  private initialRect(app: AppDefinition): Rect {
    const { w: bw, h: bh } = this.bounds();
    const w = Math.min(app.width ?? 760, bw - 40);
    const hVal = Math.min(app.height ?? 520, bh - 40);
    const offset = (this.cascade++ % 6) * 28;
    return {
      x: Math.max(10, Math.round((bw - w) / 2) - 70 + offset),
      y: Math.max(10, Math.round((bh - hVal) / 2) - 50 + offset),
      w,
      h: hVal,
    };
  }

  private applyRect(win: WindowState): void {
    const s = win.el.style;
    s.left = `${win.rect.x}px`;
    s.top = `${win.rect.y}px`;
    s.width = `${win.rect.w}px`;
    s.height = `${win.rect.h}px`;
  }

  private setSnap(win: WindowState, snap: Snap): void {
    win.snap = snap;
    for (const cls of ALL_SNAPS) win.el.classList.remove(`snap-${cls}`);
    if (snap) win.el.classList.add(`snap-${snap}`);
    const maxBtn = win.el.querySelector('.win-max');
    if (maxBtn) {
      maxBtn.replaceChildren(fromHTML(snap === 'max' ? this.captionIcons.restore : this.captionIcons.maximize));
      maxBtn.setAttribute('aria-label', snap === 'max' ? 'Restore' : 'Maximize');
    }
    this.emit();
  }

  private bindWindow(win: WindowState, header: HTMLElement): void {
    win.el.addEventListener(
      'pointerdown',
      () => {
        if (this.activeId !== win.id) this.focus(win.id);
      },
      { capture: true },
    );

    header.addEventListener('dblclick', (e) => {
      if (!(e.target as HTMLElement).closest('.win-btn')) this.toggleMaximize(win.id);
    });

    header.addEventListener('auxclick', (e) => {
      if (e.button === 1 && !(e.target as HTMLElement).closest('.win-btn')) {
        e.preventDefault();
        this.lowerWindow(win.id);
      }
    });

    header.addEventListener('contextmenu', (e) => {
      if ((e.target as HTMLElement).closest('.win-btn')) return;
      e.preventDefault();
      e.stopPropagation();
      this.focus(win.id);
      this.showWindowMenu(win, e.clientX, e.clientY);
    });

    header.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || (e.target as HTMLElement).closest('.win-btn') || isMobile()) return;
      e.preventDefault();
      this.hideWindowMenu();
      header.setPointerCapture(e.pointerId);
      const layerRect = this.layer.getBoundingClientRect();
      let startX = e.clientX;
      let startY = e.clientY;
      let { x, y } = win.rect;
      let pendingSnap: Snap = null;
      let moved = false;

      const onMove = (ev: PointerEvent) => {
        const dx = ev.clientX - startX;
        const dy = ev.clientY - startY;
        if (!moved && Math.hypot(dx, dy) < 4) return;
        if (!moved && win.snap) {
          const ratio = (ev.clientX - win.el.getBoundingClientRect().left) / win.el.offsetWidth;
          this.setSnap(win, null);
          x = ev.clientX - layerRect.left - win.rect.w * ratio;
          y = 0;
          startX = ev.clientX;
          startY = ev.clientY;
        }
        moved = true;
        win.el.classList.add('dragging');
        const { w: bw, h: bh } = this.bounds();
        win.rect.x = Math.min(Math.max(x + ev.clientX - startX, 40 - win.rect.w), bw - 40);
        win.rect.y = Math.min(Math.max(y + ev.clientY - startY, 0), bh - 40);
        this.applyRect(win);

        const px = ev.clientX - layerRect.left;
        const py = ev.clientY - layerRect.top;
        const CORNER = 28;
        const EDGE = 6;

        if (px <= CORNER && py <= CORNER) pendingSnap = 'top-left';
        else if (px >= bw - CORNER && py <= CORNER) pendingSnap = 'top-right';
        else if (px <= CORNER && py >= bh - CORNER) pendingSnap = 'bottom-left';
        else if (px >= bw - CORNER && py >= bh - CORNER) pendingSnap = 'bottom-right';
        else if (py <= 4) pendingSnap = 'max';
        else if (px <= EDGE) pendingSnap = 'left';
        else if (px >= bw - EDGE) pendingSnap = 'right';
        else pendingSnap = null;

        this.showPreview(pendingSnap);
      };
      const onUp = () => {
        header.removeEventListener('pointermove', onMove);
        header.removeEventListener('pointerup', onUp);
        header.removeEventListener('pointercancel', onUp);
        win.el.classList.remove('dragging');
        this.showPreview(null);
        if (pendingSnap) this.setSnap(win, pendingSnap);
      };
      header.addEventListener('pointermove', onMove);
      header.addEventListener('pointerup', onUp);
      header.addEventListener('pointercancel', onUp);
    });

    for (const handle of win.el.querySelectorAll<HTMLElement>('.win-resize')) {
      handle.addEventListener('pointerdown', (e) => {
        if (e.button !== 0 || win.snap) return;
        e.preventDefault();
        e.stopPropagation();
        handle.setPointerCapture(e.pointerId);
        const dir = handle.dataset.dir!;
        const start = { ...win.rect, px: e.clientX, py: e.clientY };
        const onMove = (ev: PointerEvent) => {
          const dx = ev.clientX - start.px;
          const dy = ev.clientY - start.py;
          const r = win.rect;
          if (dir.includes('e')) r.w = Math.max(MIN_W, start.w + dx);
          if (dir.includes('s')) r.h = Math.max(MIN_H, start.h + dy);
          if (dir.includes('w')) {
            r.w = Math.max(MIN_W, start.w - dx);
            r.x = start.x + start.w - r.w;
          }
          if (dir.includes('n')) {
            r.h = Math.max(MIN_H, start.h - dy);
            r.y = Math.max(0, start.y + start.h - r.h);
          }
          this.applyRect(win);
        };
        const onUp = () => {
          handle.removeEventListener('pointermove', onMove);
          handle.removeEventListener('pointerup', onUp);
        };
        handle.addEventListener('pointermove', onMove);
        handle.addEventListener('pointerup', onUp);
      });
    }
  }

  private buildSnapLayoutControl(winId: string, maxBtn: HTMLElement): HTMLElement {
    let showTimer = 0;
    let hideTimer = 0;

    const zoneBtn = (zone: Exclude<Snap, null>, cls: string, label: string) =>
      h('button', {
        class: `snap-zone ${cls}`,
        type: 'button',
        'aria-label': label,
        title: label,
        onclick: (e: Event) => {
          e.stopPropagation();
          hideNow();
          this.snapWindow(winId, zone);
        },
      });

    const flyout = h(
      'div',
      { class: 'win-snap-flyout', role: 'menu', 'aria-label': 'Snap layouts', hidden: true },
      h(
        'div',
        { class: 'snap-layout sl-2col' },
        zoneBtn('left', 'sz-full', 'Snap left half'),
        zoneBtn('right', 'sz-full', 'Snap right half'),
      ),
      h(
        'div',
        { class: 'snap-layout sl-left-stack' },
        zoneBtn('left', 'sz-span-y', 'Snap left half'),
        zoneBtn('top-right', '', 'Snap top right'),
        zoneBtn('bottom-right', '', 'Snap bottom right'),
      ),
      h(
        'div',
        { class: 'snap-layout sl-right-stack' },
        zoneBtn('top-left', '', 'Snap top left'),
        zoneBtn('right', 'sz-span-y', 'Snap right half'),
        zoneBtn('bottom-left', '', 'Snap bottom left'),
      ),
      h(
        'div',
        { class: 'snap-layout sl-quad' },
        zoneBtn('top-left', '', 'Snap top left'),
        zoneBtn('top-right', '', 'Snap top right'),
        zoneBtn('bottom-left', '', 'Snap bottom left'),
        zoneBtn('bottom-right', '', 'Snap bottom right'),
      ),
    );

    const hideNow = () => {
      window.clearTimeout(showTimer);
      window.clearTimeout(hideTimer);
      flyout.hidden = true;
    };

    const wrap = h('div', { class: 'win-max-wrap' }, maxBtn, flyout);
    wrap.addEventListener('pointerenter', () => {
      window.clearTimeout(hideTimer);
      showTimer = window.setTimeout(() => {
        flyout.hidden = false;
      }, 240);
    });
    wrap.addEventListener('pointerleave', () => {
      window.clearTimeout(showTimer);
      hideTimer = window.setTimeout(() => {
        flyout.hidden = true;
      }, 160);
    });
    maxBtn.addEventListener('click', hideNow);
    return wrap;
  }

  private showPreview(snap: Snap): void {
    this.preview.hidden = !snap;
    this.preview.className = `snap-preview ${snap ? `snap-${snap}` : ''}`;
  }
}
