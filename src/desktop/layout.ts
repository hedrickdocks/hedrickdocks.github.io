import { ICON_SIZE_METRICS, type IconSizeMetrics, type IconSizePreset, type StartCorner } from './settings';

export interface Point {
  x: number;
  y: number;
}

export interface GridSlot {
  col: number;
  row: number;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export const ICON_W = ICON_SIZE_METRICS.standard.iconW;
export const ICON_H = ICON_SIZE_METRICS.standard.iconH;
export const ICON_PAD = 14;
export const CELL_X = ICON_SIZE_METRICS.standard.cellX;
export const CELL_Y = ICON_SIZE_METRICS.standard.cellY;

export function clampIconPosition(
  pos: Point,
  areaW: number,
  areaH: number,
  preset: IconSizePreset = 'standard',
): Point {
  const m = ICON_SIZE_METRICS[preset];
  const maxX = Math.max(ICON_PAD, Math.round(areaW - m.iconW - ICON_PAD));
  const maxY = Math.max(ICON_PAD, Math.round(areaH - m.iconH - ICON_PAD));
  return {
    x: Math.max(ICON_PAD, Math.min(Math.round(pos.x), maxX)),
    y: Math.max(ICON_PAD, Math.min(Math.round(pos.y), maxY)),
  };
}

export function gridDimensions(
  areaW: number,
  areaH: number,
  preset: IconSizePreset = 'standard',
): { cols: number; rows: number; metrics: IconSizeMetrics } {
  const metrics = ICON_SIZE_METRICS[preset];
  const cols = Math.max(1, Math.floor((areaW - ICON_PAD * 2 + (metrics.cellX - metrics.iconW)) / metrics.cellX));
  const rows = Math.max(1, Math.floor((areaH - ICON_PAD * 2 + (metrics.cellY - metrics.iconH)) / metrics.cellY));
  return { cols, rows, metrics };
}

export function slotToPoint(
  slot: GridSlot,
  areaW: number,
  areaH: number,
  preset: IconSizePreset = 'standard',
): Point {
  const m = ICON_SIZE_METRICS[preset];
  return clampIconPosition({ x: ICON_PAD + slot.col * m.cellX, y: ICON_PAD + slot.row * m.cellY }, areaW, areaH, preset);
}

export function pointToSlot(
  pt: Point,
  cols: number,
  rows: number,
  preset: IconSizePreset = 'standard',
): GridSlot {
  const m = ICON_SIZE_METRICS[preset];
  return {
    col: Math.max(0, Math.min(cols - 1, Math.round((pt.x - ICON_PAD) / m.cellX))),
    row: Math.max(0, Math.min(rows - 1, Math.round((pt.y - ICON_PAD) / m.cellY))),
  };
}

export function defaultGridSlots(
  ids: readonly string[],
  cols: number,
  rows: number,
  startCorner: StartCorner = 'top-left',
  mobile = false,
): Record<string, GridSlot> {
  const out: Record<string, GridSlot> = {};
  const maxCols = Math.max(1, cols);
  const maxRows = Math.max(1, rows);

  ids.forEach((id, idx) => {
    if (mobile) {
      const row = Math.min(maxRows - 1, Math.floor(idx / maxCols));
      const col = idx % maxCols;
      out[id] = { col, row };
      return;
    }
    const colIdx = Math.min(maxCols - 1, Math.floor(idx / maxRows));
    const row = idx % maxRows;
    const col = startCorner === 'top-right' ? Math.max(0, maxCols - 1 - colIdx) : colIdx;
    out[id] = { col, row };
  });
  return out;
}

const slotKey = (s: GridSlot) => `${s.col},${s.row}`;

export function findNearestFreeSlot(
  preferred: GridSlot,
  occupied: ReadonlySet<string>,
  cols: number,
  rows: number,
): GridSlot {
  const clamped: GridSlot = {
    col: Math.max(0, Math.min(cols - 1, preferred.col)),
    row: Math.max(0, Math.min(rows - 1, preferred.row)),
  };
  if (!occupied.has(slotKey(clamped))) return clamped;

  let best = clamped;
  let bestDist = Infinity;
  for (let c = 0; c < cols; c++) {
    for (let r = 0; r < rows; r++) {
      if (occupied.has(`${c},${r}`)) continue;
      const dist = (c - clamped.col) ** 2 + (r - clamped.row) ** 2;
      if (dist < bestDist) {
        bestDist = dist;
        best = { col: c, row: r };
      }
    }
  }
  return best;
}

export function snapGroupToGrid(
  movedIds: readonly string[],
  targetPoints: Record<string, Point>,
  currentSlots: Record<string, GridSlot>,
  areaW: number,
  areaH: number,
  preset: IconSizePreset = 'standard',
): Record<string, GridSlot> {
  const { cols, rows } = gridDimensions(areaW, areaH, preset);
  const movingSet = new Set(movedIds);
  const occupied = new Set<string>();
  const out: Record<string, GridSlot> = {};

  for (const [id, slot] of Object.entries(currentSlots)) {
    if (movingSet.has(id)) continue;
    const clamped = {
      col: Math.max(0, Math.min(cols - 1, slot.col)),
      row: Math.max(0, Math.min(rows - 1, slot.row)),
    };
    const free = findNearestFreeSlot(clamped, occupied, cols, rows);
    occupied.add(slotKey(free));
    out[id] = free;
  }

  const orderedMoving = [...movedIds].sort((a, b) => {
    const sa = currentSlots[a] ?? { col: 0, row: 0 };
    const sb = currentSlots[b] ?? { col: 0, row: 0 };
    return sa.col !== sb.col ? sa.col - sb.col : sa.row - sb.row;
  });

  for (const id of orderedMoving) {
    const pt = targetPoints[id] ?? { x: ICON_PAD, y: ICON_PAD };
    const pref = pointToSlot(pt, cols, rows, preset);
    const free = findNearestFreeSlot(pref, occupied, cols, rows);
    occupied.add(slotKey(free));
    out[id] = free;
  }
  return out;
}

export function fitSlotsToBounds(
  ids: readonly string[],
  slots: Record<string, GridSlot>,
  cols: number,
  rows: number,
  startCorner: StartCorner = 'top-left',
  mobile = false,
): Record<string, GridSlot> {
  const defaults = defaultGridSlots(ids, cols, rows, startCorner, mobile);
  const occupied = new Set<string>();
  const out: Record<string, GridSlot> = {};

  for (const id of ids) {
    const s = slots[id];
    if (!s) continue;
    if (s.col >= 0 && s.col < cols && s.row >= 0 && s.row < rows && !occupied.has(slotKey(s))) {
      occupied.add(slotKey(s));
      out[id] = { col: s.col, row: s.row };
    }
  }

  for (const id of ids) {
    if (out[id]) continue;
    const pref = slots[id] ?? defaults[id] ?? { col: 0, row: 0 };
    const free = findNearestFreeSlot(pref, occupied, cols, rows);
    occupied.add(slotKey(free));
    out[id] = free;
  }
  return out;
}

export function parseGridSlots(raw: string | null, ids: readonly string[]): Record<string, GridSlot> | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
    const allowed = new Set(ids);
    const out: Record<string, GridSlot> = {};
    let count = 0;
    for (const [key, val] of Object.entries(parsed as Record<string, unknown>)) {
      if (!allowed.has(key) || !val || typeof val !== 'object') continue;
      const { col, row } = val as { col?: unknown; row?: unknown };
      if (
        typeof col === 'number' &&
        typeof row === 'number' &&
        Number.isInteger(col) &&
        Number.isInteger(row) &&
        col >= 0 &&
        row >= 0
      ) {
        out[key] = { col, row };
        count++;
      }
    }
    return count > 0 ? out : null;
  } catch {
    return null;
  }
}

export function normalizeSelectionBox(x1: number, y1: number, x2: number, y2: number, areaW: number, areaH: number): Box {
  const ax = Math.max(0, Math.min(areaW, x1));
  const ay = Math.max(0, Math.min(areaH, y1));
  const bx = Math.max(0, Math.min(areaW, x2));
  const by = Math.max(0, Math.min(areaH, y2));
  return {
    x: Math.min(ax, bx),
    y: Math.min(ay, by),
    w: Math.abs(bx - ax),
    h: Math.abs(by - ay),
  };
}

export function boxesIntersect(a: Box, b: Box): boolean {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

export function parseAppOrder(raw: string | null, validIds: readonly string[]): string[] {
  const valid = new Set(validIds);
  const seen = new Set<string>();
  const out: string[] = [];

  if (raw) {
    try {
      const parsed: unknown = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (typeof item === 'string' && valid.has(item) && !seen.has(item)) {
            seen.add(item);
            out.push(item);
          }
        }
      }
    } catch {
    }
  }

  for (const id of validIds) {
    if (!seen.has(id)) out.push(id);
  }
  return out;
}

export function moveOrderItem<T>(items: readonly T[], fromIndex: number, toIndex: number): T[] {
  const copy = [...items];
  if (
    fromIndex === toIndex ||
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= copy.length ||
    toIndex >= copy.length
  ) {
    return copy;
  }
  const [moved] = copy.splice(fromIndex, 1);
  copy.splice(toIndex, 0, moved);
  return copy;
}
