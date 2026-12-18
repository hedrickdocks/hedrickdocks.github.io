import { describe, expect, it } from 'vitest';
import {
  ICON_PAD,
  boxesIntersect,
  clampIconPosition,
  defaultGridSlots,
  fitSlotsToBounds,
  gridDimensions,
  moveOrderItem,
  normalizeSelectionBox,
  parseAppOrder,
  parseGridSlots,
  pointToSlot,
  slotToPoint,
  snapGroupToGrid,
} from './layout';
import { ICON_SIZE_METRICS, sanitizeSettings, SettingsStore } from './settings';

describe('Ubuntu DING grid, rubberband & layout helpers', () => {
  const ids = ['home', 'about', 'projects', 'resume', 'contact', 'terminal'];

  it('scales grid dimensions proportionally with Ubuntu icon size presets', () => {
    const tiny = gridDimensions(1000, 700, 'tiny');
    const large = gridDimensions(1000, 700, 'large');
    expect(tiny.cols).toBeGreaterThan(large.cols);
    expect(tiny.rows).toBeGreaterThan(large.rows);
    expect(ICON_SIZE_METRICS.tiny.imgSize).toBeLessThan(ICON_SIZE_METRICS.large.imgSize);
  });

  it('clamps icon coordinates inside work-area bounds', () => {
    const m = ICON_SIZE_METRICS.standard;
    expect(clampIconPosition({ x: -50, y: -20 }, 1000, 700)).toEqual({ x: ICON_PAD, y: ICON_PAD });
    expect(clampIconPosition({ x: 5000, y: 4000 }, 1000, 700)).toEqual({
      x: 1000 - m.iconW - ICON_PAD,
      y: 700 - m.iconH - ICON_PAD,
    });
    expect(clampIconPosition({ x: 999, y: 999 }, 50, 50)).toEqual({ x: ICON_PAD, y: ICON_PAD });
  });

  it('assigns default grid slots from top-left or top-right corner', () => {
    const tl = defaultGridSlots(ids, 6, 4, 'top-left', false);
    expect(tl.home).toEqual({ col: 0, row: 0 });
    expect(tl.contact).toEqual({ col: 1, row: 0 });

    const tr = defaultGridSlots(ids, 6, 4, 'top-right', false);
    expect(tr.home).toEqual({ col: 5, row: 0 });
    expect(tr.contact).toEqual({ col: 4, row: 0 });

    const mob = defaultGridSlots(ids, 3, 4, 'top-left', true);
    expect(mob.home).toEqual({ col: 0, row: 0 });
    expect(mob.about).toEqual({ col: 1, row: 0 });
    expect(mob.resume).toEqual({ col: 0, row: 1 });
  });

  it('snaps single and multi-selected icon groups onto distinct grid cells without overlap', () => {
    const { cols, rows, metrics } = gridDimensions(1000, 700, 'standard');
    const initial = defaultGridSlots(ids, cols, rows, 'top-left', false);

    const targetPt = slotToPoint({ col: 3, row: 1 }, 1000, 700, 'standard');
    const snapped = snapGroupToGrid(
      ['about', 'projects'],
      { about: targetPt, projects: { x: targetPt.x + 5, y: targetPt.y + 5 } },
      initial,
      1000,
      700,
      'standard',
    );

    expect(snapped.home).toEqual(initial.home);
    expect(snapped.about).toEqual({ col: 3, row: 1 });
    expect(snapped.projects).not.toEqual(snapped.about);

    expect(pointToSlot({ x: ICON_PAD + metrics.cellX * 2 + 10, y: ICON_PAD + metrics.cellY }, cols, rows, 'standard')).toEqual({
      col: 2,
      row: 1,
    });
  });

  it('reflows out-of-bounds slots cleanly when viewport shrinks', () => {
    const slots = {
      home: { col: 0, row: 0 },
      about: { col: 8, row: 5 },
    };
    const fitted = fitSlotsToBounds(['home', 'about'], slots, 4, 3, 'top-left', false);
    expect(fitted.home).toEqual({ col: 0, row: 0 });
    expect(fitted.about.col).toBeLessThan(4);
    expect(fitted.about.row).toBeLessThan(3);
    expect(fitted.about).not.toEqual(fitted.home);
  });

  it('computes normalized rubberband selection boxes and icon intersections', () => {
    const box = normalizeSelectionBox(300, 250, 50, 30, 1000, 700);
    expect(box).toEqual({ x: 50, y: 30, w: 250, h: 220 });
    expect(boxesIntersect(box, { x: 14, y: 14, w: 90, h: 98 })).toBe(true);
    expect(boxesIntersect(box, { x: 400, y: 400, w: 90, h: 98 })).toBe(false);
  });

  it('parses persisted grid slots and app orders safely', () => {
    expect(parseGridSlots('{bad', ids)).toBeNull();
    expect(parseGridSlots(JSON.stringify({ home: { col: -1, row: 0 }, unknown: { col: 1, row: 1 } }), ids)).toBeNull();
    expect(parseGridSlots(JSON.stringify({ home: { col: 2, row: 1 }, about: { col: 1.5, row: 0 } }), ids)).toEqual({
      home: { col: 2, row: 1 },
    });

    const defaults = ['files', 'terminal', 'about', 'projects'];
    expect(parseAppOrder(JSON.stringify(['projects', 'about', 'projects', 'unknown', 42]), defaults)).toEqual([
      'projects',
      'about',
      'files',
      'terminal',
    ]);
    expect(moveOrderItem(['a', 'b', 'c', 'd'], 0, 2)).toEqual(['b', 'c', 'a', 'd']);
  });
});

describe('Ubuntu Settings validation', () => {
  it('sanitizes invalid settings, clamps dock size, and migrates legacy wallpaper index', () => {
    const s = sanitizeSettings(
      {
        style: 'neon',
        accent: 'invalid',
        wallpaper: 'xss://bad',
        iconSize: 'gigantic',
        startCorner: 'bottom',
        showHome: 'yes',
        dockPosition: 'right',
        dockIconSize: 200,
        dockPanelMode: 123,
      },
      '2',
    );
    expect(s).toEqual({
      style: 'dark',
      accent: 'orange',
      wallpaper: 'wp-dusk',
      iconSize: 'standard',
      startCorner: 'top-left',
      showHome: true,
      dockPosition: 'left',
      dockIconSize: 64,
      dockPanelMode: true,
      doNotDisturb: false,
    });
  });

  it('steps icon size presets within bounds', () => {
    const store = new SettingsStore('pelos.test.settings');
    expect(store.stepIconSize(1)).toBe('large');
    expect(store.stepIconSize(1)).toBe('large');
    expect(store.stepIconSize(-1)).toBe('standard');
    expect(store.stepIconSize(-1)).toBe('small');
    expect(store.stepIconSize(-1)).toBe('tiny');
    expect(store.stepIconSize(-1)).toBe('tiny');
  });
});
