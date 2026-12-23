import { describe, expect, it, vi } from 'vitest';
import { HOME, buildFileSystem } from '../fs/vfs';
import { resolveBrowserInput } from './browser';
import { WIN11_GRID_COLS, WIN11_GRID_ROWS, win11GridMetrics, win11PointToSlot, win11SlotToPoint, win11SnapGroupToGrid } from './grid';
import { WIN_HOME, WinShell, normalizeWinPath, resolveWinTarget, vfsToWinPath, winToVfsPath } from './powershell';
import {
  DEFAULT_DARK_WALLPAPER,
  DEFAULT_LIGHT_WALLPAPER,
  DEFAULT_WIFI_NETWORK,
  WinPelSettingsStore,
  sanitizeWinPelSettings,
} from './settings';

describe('WinPelSettingsStore', () => {
  it('defaults to Windows 11 Light Mode with nature landscape wallpaper', () => {
    const store = new WinPelSettingsStore('test.winpel.defaults');
    const s = store.get();
    expect(s.theme).toBe('light');
    expect(s.wallpaper).toBe(DEFAULT_LIGHT_WALLPAPER);
    expect(s.taskbarAlign).toBe('center');
    expect(s.wifiNetwork).toBe(DEFAULT_WIFI_NETWORK);
    expect(s.monoAudio).toBe(true);
    expect(s.magnifier).toBe(false);
    expect(s.narrator).toBe(false);
    expect(s.colorFilters).toBe(false);
    expect(s.voiceAccess).toBe(false);
    expect(s.stickyKeys).toBe(false);
    expect(s.autoArrangeIcons).toBe(false);
    expect(s.alignIconsToGrid).toBe(true);
    expect(s.showDesktopIcons).toBe(true);
    expect(s.desktopSort).toBe('name');
  });

  it('persists Wi-Fi disconnection and accessibility toggles cleanly', () => {
    const store = new WinPelSettingsStore('test.winpel.qs');
    store.update({ wifiNetwork: '', colorFilters: true, monoAudio: false });
    expect(store.get().wifiNetwork).toBe('');
    expect(store.get().colorFilters).toBe(true);
    expect(store.get().monoAudio).toBe(false);

    const sanitized = sanitizeWinPelSettings({ wifiNetwork: 123, monoAudio: 'yes', desktopSort: 'invalid' });
    expect(sanitized.wifiNetwork).toBe(DEFAULT_WIFI_NETWORK);
    expect(sanitized.monoAudio).toBe(true);
    expect(sanitized.desktopSort).toBe('name');
  });

  it('auto-swaps default nature wallpapers when toggling light and dark mode', () => {
    const store = new WinPelSettingsStore('test.winpel.toggle');
    store.setTheme('dark');
    expect(store.get().theme).toBe('dark');
    expect(store.get().wallpaper).toBe(DEFAULT_DARK_WALLPAPER);

    store.setTheme('light');
    expect(store.get().theme).toBe('light');
    expect(store.get().wallpaper).toBe(DEFAULT_LIGHT_WALLPAPER);
  });

  it('preserves custom wallpapers across theme toggles and clamps bad settings', () => {
    const store = new WinPelSettingsStore('test.winpel.custom');
    store.update({ wallpaper: 'animal-593', brightness: 10, volume: 200 });
    expect(store.get().brightness).toBe(35);
    expect(store.get().volume).toBe(100);

    store.setTheme('dark');
    expect(store.get().wallpaper).toBe('animal-593');

    const bad = sanitizeWinPelSettings({ theme: 'neon', wallpaper: 'nope', taskbarAlign: 'right' });
    expect(bad.theme).toBe('light');
    expect(bad.wallpaper).toBe(DEFAULT_LIGHT_WALLPAPER);
    expect(bad.taskbarAlign).toBe('center');
  });
});

describe('WinPel path mapping & PowerShell (WinShell)', () => {
  const createShell = () => {
    const fs = buildFileSystem();
    const lines: string[] = [];
    const io = {
      print: (text: string) => {
        lines.push(text);
      },
      html: (markup: string) => {
        lines.push(markup);
      },
      clear: () => {
        lines.length = 0;
      },
    };
    const host = {
      openApp: vi.fn(() => true),
      openFile: vi.fn(() => true),
      reboot: vi.fn(),
      shutdown: vi.fn(),
      close: vi.fn(),
    };
    const shell = new WinShell(fs, io, host);
    return { fs, shell, lines, host };
  };

  it('maps between VFS paths and Windows C:\\ and D:\\ paths case-insensitively', () => {
    const fs = buildFileSystem();
    expect(vfsToWinPath(HOME, 'C')).toBe(WIN_HOME);
    expect(vfsToWinPath(`${HOME}/Projects/enertrack.md`, 'C')).toBe('C:\\Users\\Hedrick\\Projects\\enertrack.md');
    expect(vfsToWinPath('/etc/os-release', 'D')).toBe('D:\\etc\\os-release');

    expect(normalizeWinPath(WIN_HOME, 'projects\\enertrack.md')).toBe('C:\\Users\\Hedrick\\projects\\enertrack.md');
    expect(winToVfsPath(fs, 'c:\\users\\hedrick\\projects\\enertrack.md')).toBe(`${HOME}/Projects/enertrack.md`);
    expect(resolveWinTarget(fs, 'D:\\etc\\os-release')?.kind).toBe('vfs');
  });

  it('runs core Windows/PowerShell and portfolio commands', () => {
    const { shell, lines, host } = createShell();

    expect(shell.execute('dir')).toBe(0);
    expect(lines.join('\n')).toContain('Projects');

    expect(shell.execute('cd projects')).toBe(0);
    expect(shell.cwd).toBe('C:\\Users\\Hedrick\\Projects');

    lines.length = 0;
    expect(shell.execute('type enertrack.md')).toBe(0);
    expect(lines.join('\n')).toContain('EnerTrack');

    lines.length = 0;
    expect(shell.execute('ver')).toBe(0);
    expect(lines.join('\n')).toContain('WinPel');

    lines.length = 0;
    expect(shell.execute('systeminfo')).toBe(0);
    expect(lines.join('\n')).toContain('Solaris Energy Solutions');

    lines.length = 0;
    expect(shell.execute('projects')).toBe(0);
    expect(lines.join('\n')).toContain('HR Management System');

    expect(shell.execute('D:')).toBe(0);
    expect(shell.cwd).toBe('D:\\');

    expect(shell.execute('restart')).toBe(0);
    expect(host.reboot).toHaveBeenCalledTimes(1);

    expect(shell.execute('shutdown')).toBe(0);
    expect(host.shutdown).toHaveBeenCalledTimes(1);

    expect(shell.execute('start browser')).toBe(0);
    expect(host.openApp).toHaveBeenCalledWith('browser');

    expect(shell.execute('start https://www.google.com')).toBe(0);
    expect(host.openApp).toHaveBeenCalledWith('browser', 'https://www.google.com');
  });

  it('supports Tab completion for commands and file paths', () => {
    const { shell } = createShell();
    expect(shell.complete('systemi').value).toBe('systeminfo ');
    expect(shell.complete('cd Pro').value).toBe('cd Projects');
    expect(shell.complete('type Projects\\ener').value).toBe('type Projects\\enertrack.md');
  });
});

describe('WinPel 21x9 desktop icon grid', () => {
  it('computes an exact 21x9 grid on desktop and snaps icons without overlap', () => {
    const m = win11GridMetrics(1920, 1032, 'standard', false);
    expect(m.cols).toBe(WIN11_GRID_COLS);
    expect(m.rows).toBe(WIN11_GRID_ROWS);
    expect(m.cols).toBe(21);
    expect(m.rows).toBe(9);

    const farCorner = win11SlotToPoint({ col: 20, row: 8 }, m);
    expect(win11PointToSlot(farCorner, m)).toEqual({ col: 20, row: 8 });

    const snapped = win11SnapGroupToGrid(
      ['a', 'b'],
      { a: farCorner, b: farCorner },
      { a: { col: 0, row: 0 }, b: { col: 0, row: 1 } },
      m,
    );
    expect(snapped.a).toEqual({ col: 20, row: 8 });
    expect(snapped.b).not.toEqual(snapped.a);
    expect(snapped.b.col).toBeLessThan(21);
    expect(snapped.b.row).toBeLessThan(9);
  });
});

describe('WinPel Browser URL & Google Search resolver', () => {
  it('routes blank and newtab inputs to native Google New Tab', () => {
    expect(resolveBrowserInput('').kind).toBe('newtab');
    expect(resolveBrowserInput('browser://newtab').kind).toBe('newtab');
  });

  it('converts plain text into embedded Google Search URLs with igu=1', () => {
    const res = resolveBrowserInput('dyson sphere energy');
    expect(res.kind).toBe('iframe');
    if (res.kind === 'iframe') {
      expect(res.embedUrl).toBe('https://www.google.com/search?igu=1&q=dyson%20sphere%20energy');
      expect(res.displayUrl).toBe('https://www.google.com/search?q=dyson%20sphere%20energy');
    }
  });

  it('normalizes domains, injects igu=1 for Google, embeds YouTube, guards frame-blocked hosts, and allows local PDF', () => {
    const wiki = resolveBrowserInput('en.wikipedia.org/wiki/Windows_11');
    expect(wiki.kind).toBe('iframe');
    if (wiki.kind === 'iframe') expect(wiki.embedUrl).toBe('https://en.wikipedia.org/wiki/Windows_11');

    const google = resolveBrowserInput('https://www.google.com/search?q=winpel');
    expect(google.kind).toBe('iframe');
    if (google.kind === 'iframe') {
      expect(google.embedUrl).toContain('igu=1');
      expect(google.displayUrl).not.toContain('igu=1');
    }

    const yt = resolveBrowserInput('https://www.youtube.com/watch?v=dQw4w9WgXcQ');
    expect(yt.kind).toBe('iframe');
    if (yt.kind === 'iframe') expect(yt.embedUrl).toBe('https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ');

    const gh = resolveBrowserInput('https://github.com/hedrickdocks');
    expect(gh.kind).toBe('external-only');

    const pdf = resolveBrowserInput('/resume.pdf');
    expect(pdf.kind).toBe('iframe');
    expect(pdf.isLocal).toBe(true);
  });
});
