import { os, winOs } from '../content/profile';

export type BootOsId = 'pelos' | 'winpel';
export type BootScreen = 'tty' | 'desktop';

export interface BootEntry {
  id: BootOsId;
  label: string;
  osName: string;
  device: string;
  selectable: boolean;
  locked: boolean;
  statusBadge?: string;
}

export interface BootSession {
  os: BootOsId;
  screen: BootScreen;
  expiresAt: number;
}

export const SESSION_KEY = 'pelos.session';
export const LEGACY_BOOT_KEY = 'pelos.booted';
export const SESSION_TTL_MS = 30 * 60 * 1000;

export const BOOT_ENTRIES: readonly BootEntry[] = [
  {
    id: 'pelos',
    label: `UEFI: ${os.name} ${os.version} (Linux ${os.kernel})`,
    osName: `${os.name} (Linux)`,
    device: 'P0: PELOS-LNX-SSD',
    selectable: true,
    locked: false,
  },
  {
    id: 'winpel',
    label: `UEFI: ${winOs.name} ${winOs.version} (${winOs.family} Boot Manager)`,
    osName: `${winOs.name} (${winOs.family} 11)`,
    device: 'P1: WINPEL-NT-SSD',
    selectable: true,
    locked: false,
  },
];

export function initialSelectedIndex(entries: readonly BootEntry[]): number {
  return entries.findIndex((entry) => entry.selectable);
}

export function canBootEntry(entries: readonly BootEntry[], index: number): boolean {
  const entry = entries[index];
  return Boolean(entry && entry.selectable && !entry.locked);
}

export function moveBootSelection(
  entries: readonly BootEntry[],
  currentIndex: number,
  delta: -1 | 1,
): number {
  const selectableIndices: number[] = [];
  for (let i = 0; i < entries.length; i++) {
    if (entries[i].selectable && !entries[i].locked) selectableIndices.push(i);
  }
  if (selectableIndices.length === 0) return -1;

  const currentPos = selectableIndices.indexOf(currentIndex);
  if (currentPos === -1) return selectableIndices[0];

  const nextPos = Math.max(0, Math.min(selectableIndices.length - 1, currentPos + delta));
  return selectableIndices[nextPos];
}

export function serializeSession(
  screen: BootScreen,
  osId: BootOsId = 'pelos',
  now = Date.now(),
  ttlMs = SESSION_TTL_MS,
): string {
  const payload: BootSession = {
    os: osId,
    screen,
    expiresAt: now + ttlMs,
  };
  return JSON.stringify(payload);
}

export function parseSession(raw: string | null, now = Date.now()): BootSession | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(raw) as Partial<BootSession> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    if (parsed.os !== 'pelos' && parsed.os !== 'winpel') return null;
    if (parsed.screen !== 'tty' && parsed.screen !== 'desktop') return null;
    if (typeof parsed.expiresAt !== 'number' || !Number.isFinite(parsed.expiresAt)) return null;
    if (parsed.expiresAt <= now) return null;
    return {
      os: parsed.os,
      screen: parsed.screen,
      expiresAt: parsed.expiresAt,
    };
  } catch {
    return null;
  }
}

export function isSessionActive(raw: string | null, now = Date.now()): boolean {
  return parseSession(raw, now) !== null;
}
