import fs from 'node:fs';
import path from 'node:path';
import { getThemeWindowBackground } from '../shared/themes';

export const WINDOW_STATE_FILENAME = 'window-state.json';
export const DEFAULT_WINDOW_WIDTH = 1320;
export const DEFAULT_WINDOW_HEIGHT = 860;
export const DEFAULT_WINDOW_MIN_WIDTH = 900;
export const DEFAULT_WINDOW_MIN_HEIGHT = 600;

export interface WindowBounds {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface PersistedWindowState extends WindowBounds {
  isMaximized: boolean;
}

export interface DisplayWorkArea {
  x: number;
  y: number;
  width: number;
  height: number;
  isPrimary?: boolean;
}

export interface ResolvedWindowLaunchConfig extends WindowBounds {
  minWidth: number;
  minHeight: number;
  isMaximized: boolean;
  backgroundColor: string;
}

export interface ResolveWindowLaunchOptions {
  savedState: PersistedWindowState | null;
  displays: readonly DisplayWorkArea[];
  theme?: unknown;
}

export interface WindowSnapshot {
  bounds: WindowBounds;
  isMaximized: boolean;
  isMinimized?: boolean;
  isFullScreen?: boolean;
}

const FALLBACK_DISPLAY: DisplayWorkArea = {
  x: 0,
  y: 0,
  width: 1360,
  height: 900,
  isPrimary: true,
};

function isValidWindowBounds(bounds: unknown): bounds is WindowBounds {
  if (!bounds || typeof bounds !== 'object') {
    return false;
  }
  const candidate = bounds as Record<string, unknown>;
  return (
    typeof candidate.x === 'number' &&
    Number.isFinite(candidate.x) &&
    typeof candidate.y === 'number' &&
    Number.isFinite(candidate.y) &&
    typeof candidate.width === 'number' &&
    Number.isFinite(candidate.width) &&
    candidate.width > 0 &&
    typeof candidate.height === 'number' &&
    Number.isFinite(candidate.height) &&
    candidate.height > 0
  );
}

function isValidPersistedWindowState(value: unknown): value is PersistedWindowState {
  if (!isValidWindowBounds(value)) {
    return false;
  }
  const candidate = value as { isMaximized?: unknown };
  return typeof candidate.isMaximized === 'boolean';
}

function normalizePersistedState(state: PersistedWindowState): PersistedWindowState {
  return {
    x: Math.round(state.x),
    y: Math.round(state.y),
    width: Math.round(state.width),
    height: Math.round(state.height),
    isMaximized: state.isMaximized,
  };
}

export function getWindowStatePath(userDataDir: string): string {
  return path.join(userDataDir, WINDOW_STATE_FILENAME);
}

export function loadWindowState(filePath: string): PersistedWindowState | null {
  try {
    if (!fs.existsSync(filePath)) {
      return null;
    }
    const raw = fs.readFileSync(filePath, 'utf8');
    const parsed: unknown = JSON.parse(raw);
    if (!isValidPersistedWindowState(parsed)) {
      return null;
    }
    return normalizePersistedState(parsed);
  } catch {
    return null;
  }
}

export function saveWindowState(filePath: string, state: PersistedWindowState): void {
  if (!isValidPersistedWindowState(state)) {
    throw new Error('Cannot persist invalid window state.');
  }
  const normalized = normalizePersistedState(state);
  const dir = path.dirname(filePath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${filePath}.${process.pid}.tmp`;
  try {
    fs.writeFileSync(tmpPath, JSON.stringify(normalized, null, 2), {
      encoding: 'utf8',
      mode: 0o600,
    });
    fs.renameSync(tmpPath, filePath);
  } catch (err) {
    try {
      if (fs.existsSync(tmpPath)) {
        fs.unlinkSync(tmpPath);
      }
    } catch {
      // Ignore temp cleanup failures.
    }
    throw err;
  }
}

function getPrimaryDisplay(displays: readonly DisplayWorkArea[]): DisplayWorkArea {
  return displays.find((display) => display.isPrimary) ?? displays[0] ?? FALLBACK_DISPLAY;
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) {
    return min;
  }
  return Math.min(Math.max(value, min), max);
}

function findMatchingDisplay(
  bounds: WindowBounds,
  displays: readonly DisplayWorkArea[],
): DisplayWorkArea | null {
  const minVisibleWidth = Math.min(100, bounds.width);
  const minVisibleHeight = Math.min(60, bounds.height);

  let bestDisplay: DisplayWorkArea | null = null;
  let bestArea = 0;

  for (const display of displays) {
    const overlapWidth =
      Math.min(bounds.x + bounds.width, display.x + display.width) - Math.max(bounds.x, display.x);
    const overlapHeight =
      Math.min(bounds.y + bounds.height, display.y + display.height) -
      Math.max(bounds.y, display.y);

    if (overlapWidth >= minVisibleWidth && overlapHeight >= minVisibleHeight) {
      const area = overlapWidth * overlapHeight;
      if (area > bestArea) {
        bestArea = area;
        bestDisplay = display;
      }
    }
  }

  return bestDisplay;
}

export function resolveWindowLaunchConfig(
  options: ResolveWindowLaunchOptions,
): ResolvedWindowLaunchConfig {
  const displays = options.displays.length > 0 ? options.displays : [FALLBACK_DISPLAY];
  const primary = getPrimaryDisplay(displays);
  const backgroundColor = getThemeWindowBackground(options.theme);
  const primaryMinWidth = Math.min(DEFAULT_WINDOW_MIN_WIDTH, primary.width);
  const primaryMinHeight = Math.min(DEFAULT_WINDOW_MIN_HEIGHT, primary.height);

  if (!options.savedState || !isValidPersistedWindowState(options.savedState)) {
    const defaultWidth = Math.min(
      DEFAULT_WINDOW_WIDTH,
      Math.max(primaryMinWidth, primary.width - 40),
    );
    const defaultHeight = Math.min(
      DEFAULT_WINDOW_HEIGHT,
      Math.max(primaryMinHeight, primary.height - 40),
    );

    return {
      x: Math.round(primary.x + (primary.width - defaultWidth) / 2),
      y: Math.round(primary.y + (primary.height - defaultHeight) / 2),
      width: defaultWidth,
      height: defaultHeight,
      minWidth: primaryMinWidth,
      minHeight: primaryMinHeight,
      isMaximized: false,
      backgroundColor,
    };
  }

  const saved = normalizePersistedState(options.savedState);
  const matchedDisplay = findMatchingDisplay(saved, displays);

  if (matchedDisplay) {
    const minWidth = Math.min(DEFAULT_WINDOW_MIN_WIDTH, primary.width, matchedDisplay.width);
    const minHeight = Math.min(DEFAULT_WINDOW_MIN_HEIGHT, primary.height, matchedDisplay.height);
    const width = clamp(saved.width, minWidth, matchedDisplay.width);
    const height = clamp(saved.height, minHeight, matchedDisplay.height);
    const x = clamp(saved.x, matchedDisplay.x, matchedDisplay.x + matchedDisplay.width - width);
    const y = clamp(saved.y, matchedDisplay.y, matchedDisplay.y + matchedDisplay.height - height);

    return {
      x,
      y,
      width,
      height,
      minWidth,
      minHeight,
      isMaximized: saved.isMaximized,
      backgroundColor,
    };
  }

  const width = clamp(saved.width, primaryMinWidth, primary.width);
  const height = clamp(saved.height, primaryMinHeight, primary.height);

  return {
    x: Math.round(primary.x + (primary.width - width) / 2),
    y: Math.round(primary.y + (primary.height - height) / 2),
    width,
    height,
    minWidth: primaryMinWidth,
    minHeight: primaryMinHeight,
    isMaximized: saved.isMaximized,
    backgroundColor,
  };
}

export class WindowStateTracker {
  private state: PersistedWindowState;
  private readonly persist: (state: PersistedWindowState) => void;
  private readonly debounceMs: number;
  private saveTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    initialState: PersistedWindowState,
    persist: (state: PersistedWindowState) => void,
    debounceMs = 250,
  ) {
    this.state = normalizePersistedState(initialState);
    this.persist = persist;
    this.debounceMs = debounceMs;
  }

  getState(): PersistedWindowState {
    return { ...this.state };
  }

  handleBoundsChange(snapshot: WindowSnapshot): void {
    if (!this.captureWindowState(snapshot)) {
      return;
    }
    this.schedulePersist();
  }

  handleMaximize(): void {
    this.state = {
      ...this.state,
      isMaximized: true,
    };
    this.flushPersist();
  }

  handleUnmaximize(normalBounds?: WindowBounds): void {
    if (normalBounds && isValidWindowBounds(normalBounds)) {
      this.state = {
        x: Math.round(normalBounds.x),
        y: Math.round(normalBounds.y),
        width: Math.round(normalBounds.width),
        height: Math.round(normalBounds.height),
        isMaximized: false,
      };
    } else {
      this.state = {
        ...this.state,
        isMaximized: false,
      };
    }
    this.flushPersist();
  }

  handleClose(snapshot?: WindowSnapshot): void {
    if (snapshot) {
      this.captureWindowState(snapshot);
    }
    this.flushPersist();
  }

  private captureWindowState(snapshot: WindowSnapshot): boolean {
    if (snapshot.isMinimized || snapshot.isFullScreen) {
      return false;
    }
    if (snapshot.isMaximized) {
      this.state = {
        ...this.state,
        isMaximized: true,
      };
    } else if (isValidWindowBounds(snapshot.bounds)) {
      this.state = {
        x: Math.round(snapshot.bounds.x),
        y: Math.round(snapshot.bounds.y),
        width: Math.round(snapshot.bounds.width),
        height: Math.round(snapshot.bounds.height),
        isMaximized: false,
      };
    }
    return true;
  }

  dispose(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
      this.saveTimer = null;
    }
  }

  private schedulePersist(): void {
    if (this.saveTimer !== null) {
      clearTimeout(this.saveTimer);
    }
    this.saveTimer = setTimeout(() => {
      this.saveTimer = null;
      this.persist(this.getState());
    }, this.debounceMs);
  }

  private flushPersist(): void {
    this.dispose();
    this.persist(this.getState());
  }
}
