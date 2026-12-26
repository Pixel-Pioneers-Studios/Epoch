/** Player settings, kept in localStorage. Read anywhere with `settings`, change with `setSettings`. */
export interface Settings {
  /** Empty until it is chosen: the browser's own, if the game has it (lang.ts). */
  language: '' | 'en' | 'es';
  /** How hard fights are (foes.ts HARDNESS). */
  difficulty: 'story' | 'survivor' | 'brutal';
  /** Mouse-look multiplier, 0.3..3. */
  sensitivity: number;
  invertY: boolean;
  /** Play-view field of view in degrees. */
  fov: number;
  /** The camera jolts when a blow lands. */
  shake: boolean;
  /** Highest device-pixel ratio to render at: lower is faster. */
  resolution: 1 | 1.5 | 2;
  shadows: 'off' | 'low' | 'high';
  /** Soft corner shading, glow, sun shafts and the lake's mirror. `low` leaves them out. */
  effects: 'low' | 'high';
  /** Give up resolution, shadows and effects below the choices above when frames come slowly (quality.ts). Choosing one of them turns it off. */
  autoQuality: boolean;
  /** Minutes between autosaves; 0 turns them off. */
  autosave: 0 | 2 | 5 | 10;
  /** 0..1 each: everything, then the world's sounds and the music within that. */
  volume: number;
  sounds: number;
  music: number;
  /** `quiet`: bars, goals and belongings show when they change (or on Tab). `full`: always. */
  hud: 'quiet' | 'full';
  showControls: boolean;
  /** Your controls, taught one at a time as each is first needed (tutor.ts). */
  tutorial: boolean;
  showLabels: boolean;
  showCompass: boolean;
}

export const DEFAULTS: Settings = {
  language: '',
  difficulty: 'survivor',
  sensitivity: 1, invertY: false, fov: 55, shake: true, resolution: 2, shadows: 'high', effects: 'high', autoQuality: true, autosave: 5,
  volume: 0.8, sounds: 1, music: 0.8, hud: 'quiet', showControls: true, tutorial: true, showLabels: true, showCompass: true,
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

/** Call `fn` now and on every change. Returns what to call to stop. */
export function onSettings(fn: (s: Settings) => void): () => void {
  listeners.push(fn);
  fn(settings);
  return () => { const i = listeners.indexOf(fn); if (i >= 0) listeners.splice(i, 1); };
}

export function setSettings(patch: Partial<Settings>): void {
  Object.assign(settings, patch);
  try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch { /* private mode */ }
  for (const fn of listeners) fn(settings);
}

export function resetSettings(): void { setSettings({ ...DEFAULTS, language: settings.language }); }
