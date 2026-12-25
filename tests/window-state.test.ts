import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  getWindowStatePath,
  loadWindowState,
  resolveWindowLaunchConfig,
  saveWindowState,
  WINDOW_STATE_FILENAME,
  WindowStateTracker,
} from '../src/main/windowState';

const tempDirs: string[] = [];

function createTempDir(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ltb-window-state-'));
  tempDirs.push(dir);
  return dir;
}

afterEach(() => {
  vi.useRealTimers();
  while (tempDirs.length > 0) {
    const dir = tempDirs.pop()!;
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe('Window state persistence', () => {
  it('saves and reloads window bounds and maximized state atomically inside userData', () => {
    const userDataDir = path.join(createTempDir(), 'nested-user-data');
    const statePath = getWindowStatePath(userDataDir);

    expect(path.basename(statePath)).toBe(WINDOW_STATE_FILENAME);
    expect(path.dirname(statePath)).toBe(userDataDir);

    saveWindowState(statePath, {
      x: 140,
      y: 85,
      width: 1240,
      height: 820,
      isMaximized: false,
    });

    expect(fs.existsSync(statePath)).toBe(true);
    expect(fs.readdirSync(userDataDir)).toEqual([WINDOW_STATE_FILENAME]);

    const loaded = loadWindowState(statePath);
    expect(loaded).toEqual({
      x: 140,
      y: 85,
      width: 1240,
      height: 820,
      isMaximized: false,
    });

    // Overwriting atomically updates persisted values cleanly
    saveWindowState(statePath, {
      x: 220,
      y: 110,
      width: 1180,
      height: 760,
      isMaximized: true,
    });

    expect(loadWindowState(statePath)).toEqual({
      x: 220,
      y: 110,
      width: 1180,
      height: 760,
      isMaximized: true,
    });
    expect(fs.readdirSync(userDataDir)).toEqual([WINDOW_STATE_FILENAME]);
  });

  it('falls back gracefully to centered default bounds when the window-state file is missing or corrupt', () => {
    const dir = createTempDir();
    const missingPath = getWindowStatePath(dir);
    expect(loadWindowState(missingPath)).toBeNull();

    // Corrupt JSON
    fs.writeFileSync(missingPath, '{not valid json', 'utf8');
    expect(loadWindowState(missingPath)).toBeNull();

    // Wrong schema / negative width / non-boolean isMaximized
    fs.writeFileSync(
      missingPath,
      JSON.stringify({ x: 100, y: 100, width: -500, height: 700, isMaximized: false }),
      'utf8',
    );
    expect(loadWindowState(missingPath)).toBeNull();

    fs.writeFileSync(
      missingPath,
      JSON.stringify({ x: 100, y: 100, width: 1100, height: 700, isMaximized: 'yes' }),
      'utf8',
    );
    expect(loadWindowState(missingPath)).toBeNull();

    // Fallback launch config centers sensible default dimensions inside primary display work area
    const standardLaunch = resolveWindowLaunchConfig({
      savedState: loadWindowState(missingPath),
      displays: [{ x: 0, y: 40, width: 1920, height: 1040, isPrimary: true }],
      theme: 'tuxedo',
    });
    expect(standardLaunch).toEqual({
      x: 300, // 0 + (1920 - 1320) / 2
      y: 130, // 40 + (1040 - 860) / 2
      width: 1320,
      height: 860,
      minWidth: 900,
      minHeight: 600,
      isMaximized: false,
      backgroundColor: '#0F1114',
    });

    // Smaller Chromebook display constrains defaults & min bounds cleanly
    const compactLaunch = resolveWindowLaunchConfig({
      savedState: null,
      displays: [{ x: 0, y: 0, width: 1024, height: 640, isPrimary: true }],
      theme: 'tuxedo',
    });
    expect(compactLaunch).toEqual({
      x: 20, // (1024 - 984) / 2
      y: 20, // (640 - 600) / 2
      width: 984,
      height: 600,
      minWidth: 900,
      minHeight: 600,
      isMaximized: false,
      backgroundColor: '#0F1114',
    });
  });

  it('resolves initial window background color from persisted SQLite theme without dark flash', () => {
    const displays = [{ x: 0, y: 0, width: 1920, height: 1080, isPrimary: true }];

    expect(
      resolveWindowLaunchConfig({ savedState: null, displays, theme: 'tuxedo' }).backgroundColor,
    ).toBe('#0F1114');
    expect(
      resolveWindowLaunchConfig({ savedState: null, displays, theme: 'dossier' }).backgroundColor,
    ).toBe('#F5F3EE');
    expect(
      resolveWindowLaunchConfig({ savedState: null, displays, theme: 'silver-birch' })
        .backgroundColor,
    ).toBe('#9DA6B0');
    expect(
      resolveWindowLaunchConfig({ savedState: null, displays, theme: undefined }).backgroundColor,
    ).toBe('#0F1114');
    expect(
      resolveWindowLaunchConfig({ savedState: null, displays, theme: 'unexpected-theme' })
        .backgroundColor,
    ).toBe('#0F1114');
  });

  it('restores valid saved bounds and maximized state on primary or connected secondary monitors', () => {
    const displays = [
      { x: -1920, y: 0, width: 1920, height: 1040, isPrimary: false },
      { x: 0, y: 0, width: 1920, height: 1040, isPrimary: true },
      { x: 1920, y: 0, width: 2560, height: 1400, isPrimary: false },
    ];

    // Valid bounds on primary monitor
    expect(
      resolveWindowLaunchConfig({
        savedState: { x: 180, y: 90, width: 1200, height: 780, isMaximized: false },
        displays,
        theme: 'dossier',
      }),
    ).toEqual({
      x: 180,
      y: 90,
      width: 1200,
      height: 780,
      minWidth: 900,
      minHeight: 600,
      isMaximized: false,
      backgroundColor: '#F5F3EE',
    });

    // Valid bounds on right external monitor with isMaximized preserved
    expect(
      resolveWindowLaunchConfig({
        savedState: { x: 2100, y: 120, width: 1440, height: 920, isMaximized: true },
        displays,
        theme: 'silver-birch',
      }),
    ).toEqual({
      x: 2100,
      y: 120,
      width: 1440,
      height: 920,
      minWidth: 900,
      minHeight: 600,
      isMaximized: true,
      backgroundColor: '#9DA6B0',
    });

    // Valid bounds on left-side monitor with negative x coordinate
    expect(
      resolveWindowLaunchConfig({
        savedState: { x: -1700, y: 80, width: 1100, height: 740, isMaximized: false },
        displays,
        theme: 'tuxedo',
      }),
    ).toEqual({
      x: -1700,
      y: 80,
      width: 1100,
      height: 740,
      minWidth: 900,
      minHeight: 600,
      isMaximized: false,
      backgroundColor: '#0F1114',
    });
  });

  it('clamps or centers off-screen and disconnected-monitor bounds safely onto active display work areas', () => {
    const laptopDisplay = [{ x: 60, y: 40, width: 1366, height: 728, isPrimary: true }];

    // Disconnected external monitor (completely off-screen to the right):
    // preserves preferred dimensions when they fit, centered on primary work area
    expect(
      resolveWindowLaunchConfig({
        savedState: { x: 2200, y: 150, width: 1100, height: 680, isMaximized: false },
        displays: laptopDisplay,
        theme: 'tuxedo',
      }),
    ).toEqual({
      x: 193, // 60 + (1366 - 1100) / 2
      y: 64, // 40 + (728 - 680) / 2
      width: 1100,
      height: 680,
      minWidth: 900,
      minHeight: 600,
      isMaximized: false,
      backgroundColor: '#0F1114',
    });

    // Disconnected large 4K monitor with oversized window dimensions:
    // clamps width & height to primary work area and centers at work area origin
    expect(
      resolveWindowLaunchConfig({
        savedState: { x: 2500, y: 200, width: 1800, height: 1100, isMaximized: true },
        displays: laptopDisplay,
        theme: 'dossier',
      }),
    ).toEqual({
      x: 60,
      y: 40,
      width: 1366,
      height: 728,
      minWidth: 900,
      minHeight: 600,
      isMaximized: true,
      backgroundColor: '#F5F3EE',
    });

    // Partially off-screen right/bottom on active display: clamps back inside work area
    expect(
      resolveWindowLaunchConfig({
        savedState: { x: 800, y: 300, width: 1000, height: 650, isMaximized: false },
        displays: laptopDisplay,
        theme: 'tuxedo',
      }),
    ).toEqual({
      x: 426, // 60 + 1366 - 1000
      y: 118, // 40 + 728 - 650
      width: 1000,
      height: 650,
      minWidth: 900,
      minHeight: 600,
      isMaximized: false,
      backgroundColor: '#0F1114',
    });

    // Only a tiny 20px sliver overlaps the primary edge from a disconnected monitor:
    // treated as disconnected and centered cleanly on primary display
    expect(
      resolveWindowLaunchConfig({
        savedState: { x: 1406, y: 100, width: 1000, height: 650, isMaximized: false },
        displays: laptopDisplay,
        theme: 'tuxedo',
      }),
    ).toEqual({
      x: 243, // 60 + (1366 - 1000) / 2
      y: 79, // 40 + (728 - 650) / 2
      width: 1000,
      height: 650,
      minWidth: 900,
      minHeight: 600,
      isMaximized: false,
      backgroundColor: '#0F1114',
    });

    // Saved dimensions below minimum bounds are clamped up to minWidth / minHeight
    expect(
      resolveWindowLaunchConfig({
        savedState: { x: 120, y: 80, width: 400, height: 300, isMaximized: false },
        displays: laptopDisplay,
        theme: 'tuxedo',
      }),
    ).toEqual({
      x: 120,
      y: 80,
      width: 900,
      height: 600,
      minWidth: 900,
      minHeight: 600,
      isMaximized: false,
      backgroundColor: '#0F1114',
    });
  });

  it('preserves last non-maximized bounds across maximize, unmaximize, minimize, and debounced move/resize', () => {
    vi.useFakeTimers();
    const statePath = getWindowStatePath(createTempDir());
    const persistSpy = vi.fn((state) => saveWindowState(statePath, state));

    const tracker = new WindowStateTracker(
      { x: 100, y: 100, width: 1200, height: 800, isMaximized: false },
      persistSpy,
      250,
    );

    // Rapid move/resize events coalesce via debounce
    tracker.handleBoundsChange({
      bounds: { x: 150, y: 120, width: 1180, height: 790 },
      isMaximized: false,
    });
    tracker.handleBoundsChange({
      bounds: { x: 240, y: 160, width: 1120, height: 740 },
      isMaximized: false,
    });

    expect(persistSpy).not.toHaveBeenCalled();
    vi.advanceTimersByTime(250);
    expect(persistSpy).toHaveBeenCalledTimes(1);
    expect(loadWindowState(statePath)).toEqual({
      x: 240,
      y: 160,
      width: 1120,
      height: 740,
      isMaximized: false,
    });

    // Maximizing preserves the last non-maximized bounds (240, 160, 1120, 740)
    tracker.handleMaximize();
    expect(loadWindowState(statePath)).toEqual({
      x: 240,
      y: 160,
      width: 1120,
      height: 740,
      isMaximized: true,
    });

    // OS resize/move emitted while maximized must NOT overwrite normal bounds
    tracker.handleBoundsChange({
      bounds: { x: 0, y: 0, width: 1920, height: 1040 },
      isMaximized: true,
    });
    vi.advanceTimersByTime(300);
    expect(loadWindowState(statePath)).toEqual({
      x: 240,
      y: 160,
      width: 1120,
      height: 740,
      isMaximized: true,
    });

    // Minimizing (e.g., Windows -32000/-32000 coordinates) and closing preserves maximized state + normal bounds
    tracker.handleBoundsChange({
      bounds: { x: -32000, y: -32000, width: 160, height: 28 },
      isMaximized: false,
      isMinimized: true,
    });
    tracker.handleClose({
      bounds: { x: -32000, y: -32000, width: 160, height: 28 },
      isMaximized: false,
      isMinimized: true,
    });
    expect(loadWindowState(statePath)).toEqual({
      x: 240,
      y: 160,
      width: 1120,
      height: 740,
      isMaximized: true,
    });

    // Unmaximizing clears isMaximized and restores normal bounds cleanly
    tracker.handleUnmaximize({ x: 240, y: 160, width: 1120, height: 740 });
    expect(loadWindowState(statePath)).toEqual({
      x: 240,
      y: 160,
      width: 1120,
      height: 740,
      isMaximized: false,
    });

    // Closing while normal flushes latest normal bounds immediately without waiting for debounce
    const callsBeforeClose = persistSpy.mock.calls.length;
    tracker.handleBoundsChange({
      bounds: { x: 310, y: 190, width: 1080, height: 710 },
      isMaximized: false,
    });
    tracker.handleClose({
      bounds: { x: 325, y: 205, width: 1080, height: 710 },
      isMaximized: false,
    });
    expect(persistSpy).toHaveBeenCalledTimes(callsBeforeClose + 1);
    expect(loadWindowState(statePath)).toEqual({
      x: 325,
      y: 205,
      width: 1080,
      height: 710,
      isMaximized: false,
    });

    // Pending debounce timer was cleared on close, so advancing timers does not double-save
    vi.advanceTimersByTime(500);
    expect(persistSpy).toHaveBeenCalledTimes(callsBeforeClose + 1);
  });
});
