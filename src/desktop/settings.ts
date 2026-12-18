import { storageGet, storageSet } from '../utils/dom';

export type IconSizePreset = 'tiny' | 'small' | 'standard' | 'large';
export const ICON_SIZE_ORDER: readonly IconSizePreset[] = ['tiny', 'small', 'standard', 'large'];

export interface IconSizeMetrics {
  iconW: number;
  iconH: number;
  imgSize: number;
  fontSize: number;
  cellX: number;
  cellY: number;
}

export const ICON_SIZE_METRICS: Record<IconSizePreset, IconSizeMetrics> = {
  tiny: { iconW: 68, iconH: 76, imgSize: 32, fontSize: 11, cellX: 78, cellY: 86 },
  small: { iconW: 78, iconH: 88, imgSize: 40, fontSize: 12, cellX: 90, cellY: 98 },
  standard: { iconW: 90, iconH: 98, imgSize: 48, fontSize: 12.5, cellX: 102, cellY: 110 },
  large: { iconW: 108, iconH: 118, imgSize: 62, fontSize: 13.5, cellX: 120, cellY: 130 },
};

export type StartCorner = 'top-left' | 'top-right';
export type DockPosition = 'left' | 'bottom';
export type ColorStyle = 'dark' | 'light';

export interface AccentColor {
  id: string;
  label: string;
  hex: string;
  hover: string;
}

export const ACCENT_COLORS: readonly AccentColor[] = [
  { id: 'orange', label: 'Ubuntu Orange', hex: '#e95420', hover: '#f26838' },
  { id: 'bark', label: 'Bark', hex: '#787859', hover: '#8c8c6a' },
  { id: 'sage', label: 'Sage', hex: '#657b69', hover: '#78907c' },
  { id: 'olive', label: 'Olive', hex: '#4b8501', hover: '#5b9e04' },
  { id: 'viridian', label: 'Viridian', hex: '#03875b', hover: '#069e6b' },
  { id: 'prussiangreen', label: 'Prussian Green', hex: '#308280', hover: '#3b9997' },
  { id: 'blue', label: 'Blue', hex: '#0073e5', hover: '#1a85f0' },
  { id: 'purple', label: 'Purple', hex: '#7764d8', hover: '#8a79e2' },
  { id: 'magenta', label: 'Magenta', hex: '#b34cb3', hover: '#c45ec4' },
  { id: 'red', label: 'Red', hex: '#da3450', hover: '#e54963' },
];

export interface WallpaperDef {
  id: string;
  name: string;
  kind: 'gradient' | 'web';
  cssClass?: string;
  fullUrl?: string;
  thumbUrl?: string;
  previewGradient: string;
}

const picsum = (id: string, name: string, previewGradient: string): WallpaperDef => ({
  id: `web-${id}`,
  name,
  kind: 'web',
  fullUrl: `https://picsum.photos/id/${id}/1920/1080`,
  thumbUrl: `https://picsum.photos/id/${id}/320/180`,
  previewGradient,
});

export const WALLPAPERS: readonly WallpaperDef[] = [
  {
    id: 'wp-jammy',
    name: 'Ubuntu Jammy',
    kind: 'gradient',
    cssClass: 'wp-jammy',
    previewGradient: 'linear-gradient(135deg, #2c001e 0%, #5e1742 52%, #e95420 100%)',
  },
  {
    id: 'wp-noble',
    name: 'Ubuntu Noble',
    kind: 'gradient',
    cssClass: 'wp-noble',
    previewGradient: 'linear-gradient(155deg, #3a0b2e 0%, #862c49 50%, #f47421 100%)',
  },
  {
    id: 'wp-dusk',
    name: 'Aubergine Dusk',
    kind: 'gradient',
    cssClass: 'wp-dusk',
    previewGradient: 'linear-gradient(140deg, #0e1624 0%, #1d2a44 55%, #3584e4 100%)',
  },
  {
    id: 'wp-mint',
    name: 'Emerald Tide',
    kind: 'gradient',
    cssClass: 'wp-mint',
    previewGradient: 'linear-gradient(135deg, #0d2224 0%, #163a37 52%, #26a269 100%)',
  },
  picsum('1015', 'Nordic Fjord', 'linear-gradient(135deg, #1b3b4b 0%, #3a6073 100%)'),
  picsum('1016', 'Red Canyon', 'linear-gradient(135deg, #4b1d12 0%, #b55433 100%)'),
  picsum('1018', 'Highland Ridges', 'linear-gradient(135deg, #243949 0%, #517fa4 100%)'),
  picsum('1036', 'Alpine Peaks', 'linear-gradient(135deg, #2c3e50 0%, #6d8397 100%)'),
  picsum('1043', 'Misty Pines', 'linear-gradient(135deg, #1e352f 0%, #4b7365 100%)'),
  picsum('1050', 'Coastal Cliffs', 'linear-gradient(135deg, #1f3347 0%, #4e7794 100%)'),
  picsum('28', 'Emerald Woods', 'linear-gradient(135deg, #132a1d 0%, #386641 100%)'),
  picsum('29', 'Glacier Summit', 'linear-gradient(135deg, #1c2e42 0%, #55789b 100%)'),
];

export interface DesktopSettings {
  style: ColorStyle;
  accent: string;
  wallpaper: string;
  iconSize: IconSizePreset;
  startCorner: StartCorner;
  showHome: boolean;
  dockPosition: DockPosition;
  dockIconSize: number;
  dockPanelMode: boolean;
  doNotDisturb: boolean;
}

export const DEFAULT_SETTINGS: DesktopSettings = {
  style: 'dark',
  accent: 'orange',
  wallpaper: 'wp-jammy',
  iconSize: 'standard',
  startCorner: 'top-left',
  showHome: true,
  dockPosition: 'left',
  dockIconSize: 48,
  dockPanelMode: true,
  doNotDisturb: false,
};

const VALID_ACCENTS = new Set(ACCENT_COLORS.map((a) => a.id));
const VALID_WALLPAPERS = new Set(WALLPAPERS.map((w) => w.id));
const VALID_ICON_SIZES = new Set<IconSizePreset>(ICON_SIZE_ORDER);

export function sanitizeSettings(raw: unknown, legacyWp?: string | null): DesktopSettings {
  const src = raw && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};

  let fallbackWp = DEFAULT_SETTINGS.wallpaper;
  if (legacyWp != null) {
    const idx = Number.parseInt(legacyWp, 10);
    if (Number.isInteger(idx) && idx >= 0 && idx < 4) fallbackWp = WALLPAPERS[idx].id;
  }

  const dockSizeRaw = typeof src.dockIconSize === 'number' && Number.isFinite(src.dockIconSize) ? src.dockIconSize : DEFAULT_SETTINGS.dockIconSize;

  return {
    style: src.style === 'light' || src.style === 'dark' ? src.style : DEFAULT_SETTINGS.style,
    accent: typeof src.accent === 'string' && VALID_ACCENTS.has(src.accent) ? src.accent : DEFAULT_SETTINGS.accent,
    wallpaper: typeof src.wallpaper === 'string' && VALID_WALLPAPERS.has(src.wallpaper) ? src.wallpaper : fallbackWp,
    iconSize:
      typeof src.iconSize === 'string' && VALID_ICON_SIZES.has(src.iconSize as IconSizePreset)
        ? (src.iconSize as IconSizePreset)
        : DEFAULT_SETTINGS.iconSize,
    startCorner: src.startCorner === 'top-left' || src.startCorner === 'top-right' ? src.startCorner : DEFAULT_SETTINGS.startCorner,
    showHome: typeof src.showHome === 'boolean' ? src.showHome : DEFAULT_SETTINGS.showHome,
    dockPosition: src.dockPosition === 'left' || src.dockPosition === 'bottom' ? src.dockPosition : DEFAULT_SETTINGS.dockPosition,
    dockIconSize: Math.max(32, Math.min(64, Math.round(dockSizeRaw))),
    dockPanelMode: typeof src.dockPanelMode === 'boolean' ? src.dockPanelMode : DEFAULT_SETTINGS.dockPanelMode,
    doNotDisturb: typeof src.doNotDisturb === 'boolean' ? src.doNotDisturb : DEFAULT_SETTINGS.doNotDisturb,
  };
}

export class SettingsStore {
  private state: DesktopSettings;
  private readonly listeners = new Set<(s: DesktopSettings) => void>();

  constructor(private readonly storageKey = 'pelos.settings') {
    this.state = this.load();
  }

  private load(): DesktopSettings {
    const rawStr = storageGet(this.storageKey);
    const legacyWp = storageGet('pelos.wallpaper');
    if (!rawStr) return sanitizeSettings(null, legacyWp);
    try {
      return sanitizeSettings(JSON.parse(rawStr), legacyWp);
    } catch {
      return sanitizeSettings(null, legacyWp);
    }
  }

  get(): DesktopSettings {
    return this.state;
  }

  update(patch: Partial<DesktopSettings>): void {
    this.state = sanitizeSettings({ ...this.state, ...patch });
    storageSet(this.storageKey, JSON.stringify(this.state));
    for (const fn of this.listeners) fn(this.state);
  }

  stepIconSize(delta: -1 | 1): IconSizePreset {
    const idx = ICON_SIZE_ORDER.indexOf(this.state.iconSize);
    const nextIdx = Math.max(0, Math.min(ICON_SIZE_ORDER.length - 1, idx + delta));
    const next = ICON_SIZE_ORDER[nextIdx];
    if (next !== this.state.iconSize) this.update({ iconSize: next });
    return next;
  }

  subscribe(fn: (s: DesktopSettings) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export const settingsStore = new SettingsStore();
