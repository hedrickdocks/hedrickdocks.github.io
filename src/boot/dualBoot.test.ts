import { describe, expect, it } from 'vitest';
import {
  BOOT_ENTRIES,
  SESSION_TTL_MS,
  canBootEntry,
  initialSelectedIndex,
  isSessionActive,
  moveBootSelection,
  parseSession,
  serializeSession,
} from './dualBoot';

describe('Dual-boot BIOS entries (PelOS & WinPel)', () => {
  it('exposes both PelOS and WinPel as unlocked and selectable', () => {
    const pelos = BOOT_ENTRIES.find((e) => e.id === 'pelos');
    const winpel = BOOT_ENTRIES.find((e) => e.id === 'winpel');

    expect(pelos?.selectable).toBe(true);
    expect(pelos?.locked).toBe(false);
    expect(winpel?.selectable).toBe(true);
    expect(winpel?.locked).toBe(false);
    expect(canBootEntry(BOOT_ENTRIES, 0)).toBe(true);
    expect(canBootEntry(BOOT_ENTRIES, 1)).toBe(true);
  });

  it('starts on PelOS and moves smoothly between PelOS and WinPel', () => {
    const start = initialSelectedIndex(BOOT_ENTRIES);
    expect(start).toBe(0);
    expect(moveBootSelection(BOOT_ENTRIES, 0, 1)).toBe(1);
    expect(moveBootSelection(BOOT_ENTRIES, 1, 1)).toBe(1);
    expect(moveBootSelection(BOOT_ENTRIES, 1, -1)).toBe(0);
    expect(moveBootSelection(BOOT_ENTRIES, 0, -1)).toBe(0);
  });
});

describe('Dual-boot session TTL for both operating systems', () => {
  const now = 1_750_000_000_000;

  it('round-trips and expires PelOS and WinPel sessions cleanly', () => {
    const pelosRaw = serializeSession('desktop', 'pelos', now, SESSION_TTL_MS);
    const winRaw = serializeSession('desktop', 'winpel', now, SESSION_TTL_MS);

    expect(parseSession(pelosRaw, now + 1000)).toEqual({
      os: 'pelos',
      screen: 'desktop',
      expiresAt: now + SESSION_TTL_MS,
    });
    expect(parseSession(winRaw, now + 1000)).toEqual({
      os: 'winpel',
      screen: 'desktop',
      expiresAt: now + SESSION_TTL_MS,
    });

    expect(isSessionActive(winRaw, now + SESSION_TTL_MS - 1)).toBe(true);
    expect(isSessionActive(winRaw, now + SESSION_TTL_MS)).toBe(false);
  });

  it('rejects unknown OS ids or malformed JSON', () => {
    expect(parseSession(null, now)).toBeNull();
    expect(parseSession('{broken', now)).toBeNull();
    expect(parseSession(JSON.stringify({ os: 'macos', screen: 'desktop', expiresAt: now + 60_000 }), now)).toBeNull();
  });
});
