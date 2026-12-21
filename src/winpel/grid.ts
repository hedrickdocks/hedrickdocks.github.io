import type { IconSizePreset } from '../desktop/settings';
import { findNearestFreeSlot, type GridSlot, type Point } from '../desktop/layout';

export const WIN11_GRID_COLS = 21;
export const WIN11_GRID_ROWS = 9;
export const WIN11_GRID_PAD = 6;

export interface Win11GridMetrics {
  cols: number;
  rows: number;
  cellW: number;
  cellH: number;
  iconW: number;
  iconH: number;
  imgSize: number;
  fontSize: number;
}

export function win11GridMetrics(
  areaW: number,
  areaH: number,
  preset: IconSizePreset = 'standard',
  mobile = false,
): Win11GridMetrics {
  const cols = mobile ? Math.max(4, Math.floor((areaW - WIN11_GRID_PAD * 2) / 76)) : WIN11_GRID_COLS;
  const rows = WIN11_GRID_ROWS;
  const usableW = Math.max(cols * 44, areaW - WIN11_GRID_PAD * 2);
  const usableH = Math.max(rows * 56, areaH - WIN11_GRID_PAD * 2);
  const stdW = preset === 'small' ? 68 : preset === 'large' ? 88 : 76;
  const stdH = preset === 'small' ? 76 : preset === 'large' ? 100 : 88;
  const cellW = Math.min(stdW, Math.floor(usableW / cols));
  const cellH = Math.min(stdH, Math.floor(usableH / rows));
  const iconW = Math.max(40, cellW - 2);
  const iconH = Math.max(52, cellH - 2);

  const desiredImg = preset === 'small' ? 32 : preset === 'large' ? 50 : 42;
  const maxImg = Math.max(22, Math.min(iconW - 10, iconH - 30));
  const imgSize = Math.min(desiredImg, maxImg);
  const fontSize = preset === 'small' ? 11 : preset === 'large' ? 12.5 : 12;

  return { cols, rows, cellW, cellH, iconW, iconH, imgSize, fontSize };
}

export function win11SlotToPoint(slot: GridSlot, m: Win11GridMetrics): Point {
  const col = Math.max(0, Math.min(m.cols - 1, slot.col));
  const row = Math.max(0, Math.min(m.rows - 1, slot.row));
  return {
    x: WIN11_GRID_PAD + col * m.cellW + 2,
    y: WIN11_GRID_PAD + row * m.cellH + 2,
  };
}

export function win11PointToSlot(pt: Point, m: Win11GridMetrics): GridSlot {
  return {
    col: Math.max(0, Math.min(m.cols - 1, Math.round((pt.x - WIN11_GRID_PAD) / m.cellW))),
    row: Math.max(0, Math.min(m.rows - 1, Math.round((pt.y - WIN11_GRID_PAD) / m.cellH))),
  };
}

export function win11SnapGroupToGrid(
  movedIds: readonly string[],
  targetPoints: Record<string, Point>,
  currentSlots: Record<string, GridSlot>,
  m: Win11GridMetrics,
): Record<string, GridSlot> {
  const movingSet = new Set(movedIds);
  const occupied = new Set<string>();
  const out: Record<string, GridSlot> = {};

  for (const [id, slot] of Object.entries(currentSlots)) {
    if (movingSet.has(id)) continue;
    const clamped: GridSlot = {
      col: Math.max(0, Math.min(m.cols - 1, slot.col)),
      row: Math.max(0, Math.min(m.rows - 1, slot.row)),
    };
    const free = findNearestFreeSlot(clamped, occupied, m.cols, m.rows);
    occupied.add(`${free.col},${free.row}`);
    out[id] = free;
  }

  const orderedMoving = [...movedIds].sort((a, b) => {
    const sa = currentSlots[a] ?? { col: 0, row: 0 };
    const sb = currentSlots[b] ?? { col: 0, row: 0 };
    return sa.col !== sb.col ? sa.col - sb.col : sa.row - sb.row;
  });

  for (const id of orderedMoving) {
    const pt = targetPoints[id] ?? { x: WIN11_GRID_PAD, y: WIN11_GRID_PAD };
    const pref = win11PointToSlot(pt, m);
    const free = findNearestFreeSlot(pref, occupied, m.cols, m.rows);
    occupied.add(`${free.col},${free.row}`);
    out[id] = free;
  }

  return out;
}
