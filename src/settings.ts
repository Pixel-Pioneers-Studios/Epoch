/** Player settings, kept in localStorage. Read anywhere with `settings`, change with `setSettings`. */
export interface Settings {
  /** Mouse-look multiplier, 0.3..3. */
  sensitivity: number;
  invertY: boolean;
  /** Play-view field of view in degrees. */
  fov: number;
  /** Highest device-pixel ratio to render at: lower is faster. */
  resolution: 1 | 1.5 | 2;
  shadows: 'off' | 'low' | 'high';
  /** Minutes between autosaves; 0 turns them off. */
  autosave: 0 | 2 | 5 | 10;
  /** 0..1, for the intro's sound. */
  volume: number;
  showControls: boolean;
  showLabels: boolean;
  showCompass: boolean;
}

export const DEFAULTS: Settings = {
  sensitivity: 1, invertY: false, fov: 55, resolution: 2, shadows: 'high', autosave: 5,
  volume: 0.8, showControls: true, showLabels: true, showCompass: true,
};

const KEY = 'epoch.settings';

function load(): Settings {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>;
    return { ...DEFAULTS, ...s };
  } catch { return { ...DEFAULTS }; }
}

export const settings: Settings = load();
const listeners: ((s: Settings) => void)[] = [];

export function onSettings(fn: (s: Settings) => void): void {
  listeners.push(fn);
  fn(settings);
}

export function setSettings(patch: Partial<Settings>): void {
  Object.assign(settings, patch);
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode */ }
  for (const fn of listeners) fn(settings);
}

export function resetSettings(): void { setSettings({ ...DEFAULTS }); }
