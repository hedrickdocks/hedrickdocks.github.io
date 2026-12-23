import type { IconSizePreset } from '../desktop/settings';
import { storageGet, storageSet } from '../utils/dom';

export type Win11Theme = 'light' | 'dark';
export type Win11TaskbarAlign = 'center' | 'left';
export type Win11DesktopSort = 'name' | 'size' | 'type' | 'date';

export interface Win11Accent {
  id: string;
  label: string;
  light: string;
  lightHover: string;
  dark: string;
  darkHover: string;
}

export const WIN11_ACCENTS: readonly Win11Accent[] = [
  { id: 'blue', label: 'Windows Blue', light: '#0067c0', lightHover: '#005fb8', dark: '#60cdff', darkHover: '#7cd6ff' },
  { id: 'cobalt', label: 'Cobalt', light: '#005fb8', lightHover: '#004f9a', dark: '#4cc2ff', darkHover: '#6ed0ff' },
  { id: 'iris', label: 'Iris', light: '#744da9', lightHover: '#634092', dark: '#b49be0', darkHover: '#c4b0e9' },
  { id: 'orchid', label: 'Orchid', light: '#b146c2', lightHover: '#993ba8', dark: '#e08ef0', darkHover: '#eab0f5' },
  { id: 'crimson', label: 'Crimson', light: '#c42b1c', lightHover: '#a92417', dark: '#ff8b80', darkHover: '#ffa59c' },
  { id: 'sunrise', label: 'Sunrise', light: '#ca5010', lightHover: '#b1450d', dark: '#ff9d66', darkHover: '#ffb388' },
  { id: 'emerald', label: 'Emerald', light: '#0f7b0f', lightHover: '#0c660c', dark: '#6ccb5f', darkHover: '#85d67a' },
];

export interface Win11Wallpaper {
  id: string;
  name: string;
  kind: 'image';
  imageUrl: string;
  thumbUrl: string;
  preview: string;
}

const picsumWp = (id: string, slugPrefix: 'nature' | 'animal', name: string, preview: string): Win11Wallpaper => ({
  id: `${slugPrefix}-${id}`,
  name,
  kind: 'image',
  imageUrl: `https://picsum.photos/id/${id}/1920/1080`,
  thumbUrl: `https://picsum.photos/id/${id}/320/180`,
  preview,
});

export const DEFAULT_LIGHT_WALLPAPER = 'nature-1018';
export const DEFAULT_DARK_WALLPAPER = 'nature-1043';

export const WIN11_WALLPAPERS: readonly Win11Wallpaper[] = [
  picsumWp('1018', 'nature', 'Highland Ridges', 'linear-gradient(135deg, #243949 0%, #517fa4 100%)'),
  picsumWp('1043', 'nature', 'Misty Pines', 'linear-gradient(135deg, #1e352f 0%, #4b7365 100%)'),
  picsumWp('1015', 'nature', 'Nordic Fjord', 'linear-gradient(135deg, #1b3b4b 0%, #3a6073 100%)'),
  picsumWp('1016', 'nature', 'Red Canyon', 'linear-gradient(135deg, #4b1d12 0%, #b55433 100%)'),
  picsumWp('1036', 'nature', 'Alpine Peaks', 'linear-gradient(135deg, #2c3e50 0%, #6d8397 100%)'),
  picsumWp('1050', 'nature', 'Coastal Cliffs', 'linear-gradient(135deg, #1f3347 0%, #4e7794 100%)'),
  picsumWp('28', 'nature', 'Emerald Woods', 'linear-gradient(135deg, #132a1d 0%, #386641 100%)'),
  picsumWp('29', 'nature', 'Glacier Summit', 'linear-gradient(135deg, #1c2e42 0%, #55789b 100%)'),
  picsumWp('1003', 'animal', 'Forest Deer', 'linear-gradient(135deg, #2b3322 0%, #6b705c 100%)'),
  picsumWp('1020', 'animal', 'Bear & Cubs', 'linear-gradient(135deg, #3b2f2f 0%, #7c6a58 100%)'),
  picsumWp('433', 'animal', 'Grizzly Bear', 'linear-gradient(135deg, #3d2c23 0%, #7f5a44 100%)'),
  picsumWp('593', 'animal', 'Bengal Tiger', 'linear-gradient(135deg, #4a2a12 0%, #b86b28 100%)'),
  picsumWp('659', 'animal', 'Siberian Husky', 'linear-gradient(135deg, #2d3a45 0%, #778da9 100%)'),
  picsumWp('1025', 'animal', 'Cozy Pug', 'linear-gradient(135deg, #4a4035 0%, #8e7e68 100%)'),
];

export interface WinPelSettings {
  theme: Win11Theme;
  wallpaper: string;
  accent: string;
  taskbarAlign: Win11TaskbarAlign;
  iconSize: IconSizePreset;
  brightness: number;
  volume: number;
  muted: boolean;
  nightLight: boolean;
  wifi: boolean;
  wifiNetwork: string;
  bluetooth: boolean;
  airplaneMode: boolean;
  liveCaptions: boolean;
  batterySaver: boolean;
  magnifier: boolean;
  narrator: boolean;
  colorFilters: boolean;
  monoAudio: boolean;
  voiceAccess: boolean;
  stickyKeys: boolean;
  autoArrangeIcons: boolean;
  alignIconsToGrid: boolean;
  showDesktopIcons: boolean;
  desktopSort: Win11DesktopSort;
}

export const DEFAULT_WIFI_NETWORK = 'Panic At The Cisco';

export const DEFAULT_WINPEL_SETTINGS: WinPelSettings = {
  theme: 'light',
  wallpaper: DEFAULT_LIGHT_WALLPAPER,
  accent: 'blue',
  taskbarAlign: 'center',
  iconSize: 'standard',
  brightness: 100,
  volume: 80,
  muted: false,
  nightLight: false,
  wifi: true,
  wifiNetwork: DEFAULT_WIFI_NETWORK,
  bluetooth: false,
  airplaneMode: false,
  liveCaptions: false,
  batterySaver: false,
  magnifier: false,
  narrator: false,
  colorFilters: false,
  monoAudio: true,
  voiceAccess: false,
  stickyKeys: false,
  autoArrangeIcons: false,
  alignIconsToGrid: true,
  showDesktopIcons: true,
  desktopSort: 'name',
};

const VALID_SORT_KEYS = new Set<Win11DesktopSort>(['name', 'size', 'type', 'date']);

const VALID_ICON_SIZES = new Set<IconSizePreset>(['tiny', 'small', 'standard', 'large']);

export function sanitizeWinPelSettings(raw: unknown): WinPelSettings {
  const src = raw && typeof raw === 'object' ? (raw as Record<string, unknown>) : {};
  const theme: Win11Theme = src.theme === 'dark' || src.theme === 'light' ? src.theme : DEFAULT_WINPEL_SETTINGS.theme;
  const wpValid = typeof src.wallpaper === 'string' && WIN11_WALLPAPERS.some((w) => w.id === src.wallpaper);
  const accentValid = typeof src.accent === 'string' && WIN11_ACCENTS.some((a) => a.id === src.accent);
  const iconSize =
    typeof src.iconSize === 'string' && VALID_ICON_SIZES.has(src.iconSize as IconSizePreset)
      ? (src.iconSize as IconSizePreset)
      : DEFAULT_WINPEL_SETTINGS.iconSize;

  const num = (v: unknown, min: number, max: number, fallback: number) =>
    typeof v === 'number' && Number.isFinite(v) ? Math.max(min, Math.min(max, Math.round(v))) : fallback;

  return {
    theme,
    wallpaper: wpValid ? (src.wallpaper as string) : theme === 'dark' ? DEFAULT_DARK_WALLPAPER : DEFAULT_LIGHT_WALLPAPER,
    accent: accentValid ? (src.accent as string) : DEFAULT_WINPEL_SETTINGS.accent,
    taskbarAlign: src.taskbarAlign === 'left' || src.taskbarAlign === 'center' ? src.taskbarAlign : 'center',
    iconSize,
    brightness: num(src.brightness, 35, 100, DEFAULT_WINPEL_SETTINGS.brightness),
    volume: num(src.volume, 0, 100, DEFAULT_WINPEL_SETTINGS.volume),
    muted: typeof src.muted === 'boolean' ? src.muted : false,
    nightLight: typeof src.nightLight === 'boolean' ? src.nightLight : false,
    wifi: typeof src.wifi === 'boolean' ? src.wifi : true,
    wifiNetwork: typeof src.wifiNetwork === 'string' ? src.wifiNetwork : DEFAULT_WIFI_NETWORK,
    bluetooth: typeof src.bluetooth === 'boolean' ? src.bluetooth : false,
    airplaneMode: typeof src.airplaneMode === 'boolean' ? src.airplaneMode : false,
    liveCaptions: typeof src.liveCaptions === 'boolean' ? src.liveCaptions : false,
    batterySaver: typeof src.batterySaver === 'boolean' ? src.batterySaver : false,
    magnifier: typeof src.magnifier === 'boolean' ? src.magnifier : false,
    narrator: typeof src.narrator === 'boolean' ? src.narrator : false,
    colorFilters: typeof src.colorFilters === 'boolean' ? src.colorFilters : false,
    monoAudio: typeof src.monoAudio === 'boolean' ? src.monoAudio : true,
    voiceAccess: typeof src.voiceAccess === 'boolean' ? src.voiceAccess : false,
    stickyKeys: typeof src.stickyKeys === 'boolean' ? src.stickyKeys : false,
    autoArrangeIcons: typeof src.autoArrangeIcons === 'boolean' ? src.autoArrangeIcons : false,
    alignIconsToGrid: typeof src.alignIconsToGrid === 'boolean' ? src.alignIconsToGrid : true,
    showDesktopIcons: typeof src.showDesktopIcons === 'boolean' ? src.showDesktopIcons : true,
    desktopSort:
      typeof src.desktopSort === 'string' && VALID_SORT_KEYS.has(src.desktopSort as Win11DesktopSort)
        ? (src.desktopSort as Win11DesktopSort)
        : 'name',
  };
}

export class WinPelSettingsStore {
  private state: WinPelSettings;
  private readonly listeners = new Set<(s: WinPelSettings) => void>();

  constructor(private readonly storageKey = 'winpel.settings') {
    this.state = this.load();
  }

  private load(): WinPelSettings {
    const raw = storageGet(this.storageKey);
    if (!raw) return { ...DEFAULT_WINPEL_SETTINGS };
    try {
      return sanitizeWinPelSettings(JSON.parse(raw));
    } catch {
      return { ...DEFAULT_WINPEL_SETTINGS };
    }
  }

  get(): WinPelSettings {
    return this.state;
  }

  update(patch: Partial<WinPelSettings>): void {
    this.state = sanitizeWinPelSettings({ ...this.state, ...patch });
    storageSet(this.storageKey, JSON.stringify(this.state));
    for (const fn of this.listeners) fn(this.state);
  }

  setTheme(theme: Win11Theme): void {
    const wp = this.state.wallpaper;
    const nextWallpaper =
      wp === DEFAULT_LIGHT_WALLPAPER || wp === DEFAULT_DARK_WALLPAPER
        ? theme === 'dark'
          ? DEFAULT_DARK_WALLPAPER
          : DEFAULT_LIGHT_WALLPAPER
        : wp;
    this.update({ theme, wallpaper: nextWallpaper });
  }

  subscribe(fn: (s: WinPelSettings) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }
}

export const winPelSettings = new WinPelSettingsStore();
