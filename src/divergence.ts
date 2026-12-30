/**
 * Divergence: how far Oren has strayed from his mission (teach by hand, prevent the disasters, leave people able to
 * stand without him). It is the one number the route is read from (DESIGN.md, "Paths" and "Routes and endings").
 *
 * - 0 is No technology, 100 is God, anything between is Neutral. `route()` is the only thing that says which.
 * - Only chosen acts raise it: a use of 2879 technology that someone sees, or (not built yet) a selfish act.
 * - Once it has left 0 it never goes back: teaching by hand lowers it a little, down to FLOOR.
 * - God starts at 100 and holds until it drops below FALL. It sticks: the longer it has stayed at 100, and the more
 *   often it has come back to 100, the less each lowering act takes off.
 * - After a fall back, climbing past SNAP jumps it straight to 100.
 *
 * Pure: no Game, no DOM, so a scenario can drive it directly.
 */

export type Route = 'none' | 'neutral' | 'god';
export const ROUTE_NAME: Record<Route, string> = { none: 'No technology', neutral: 'Neutral', god: 'God' };

/** What raises it. `selfish` is a hook for the God route's selfish acts; nothing calls it yet. */
export type Use = 'flare' | 'lighter' | 'link' | 'linkAgain' | 'patch' | 'bolt' | 'cutter' | 'powerAgain' | 'powerUsual' | 'selfish';

/* ---------------------------------------------------------------- tuning: every number lives here */
export const DIV = {
  /** God starts here, and this is the top. */
  GOD: 100,
  /** God falls back to Neutral only below this. */
  FALL: 70,
  /** After a fall back, climbing past this jumps to GOD. */
  SNAP: 85,
  /** Once off 0, lowering never goes under this. */
  FLOOR: 1,
  /** Taken off by one lesson taught by hand (before stickiness). */
  HAND: 2,
  /** Seconds at 100 that halve what a lowering act takes off (time sticks). */
  HOLD: 600,
  /** Each return to 100 after the first adds this much stickiness (returns stick). */
  RETURN: 0.5,
  /**
   * Added by each seen use. Tuned so that a player who takes every offer reaches 100 during Epoch III, not before:
   * per epoch about one flare at the first meeting, three or four skills put in through the link (full gain once per
   * skill per epoch, `linkAgain` for the same skill to someone else), one or two lights of the lighter (five ever), and
   * each of the three powers of the kit (src/powers.ts: full gain for the first seen use of each in an epoch,
   * `powerAgain` for the next two, `powerUsual`, nothing, after that). See scenario 114-divergence-route.
   */
  GAIN: { flare: 8, lighter: 5, link: 5, linkAgain: 1, patch: 2, bolt: 2, cutter: 2, powerAgain: 0.5, powerUsual: 0, selfish: 5 } as Record<Use, number>,
};

export interface DivState {
  /** 0..100. */
  v: number;
  /** On the God route now (latched between FALL and GOD). */
  god: boolean;
  /** Seconds spent at 100 since it last reached it. */
  held: number;
  /** How many times it has reached 100. */
  reached: number;
}

export const newDiv = (v = 0): DivState => { const d = { v: 0, god: false, held: 0, reached: 0 }; setDiv(d, v); return d; };

/** The route. The only place it is decided. */
export function route(d: DivState): Route {
  if (d.god) return 'god';
  return d.v <= 0 ? 'none' : 'neutral';
}

function reach(d: DivState): void {
  d.v = DIV.GOD;
  if (!d.god) { d.god = true; d.held = 0; d.reached++; }
}

/** A chosen act raises it. */
export function raise(d: DivState, n: number): void {
  if (!(n > 0)) return;
  d.v = Math.min(DIV.GOD, d.v + n);
  if (d.god) return;
  if (d.v >= DIV.GOD || (d.reached > 0 && d.v > DIV.SNAP)) reach(d);
}

/** How much of a lowering act gets through, 0..1: less the longer it has held 100 and the more often it came back. */
export function give(d: DivState): number {
  if (!d.god) return 1;
  return 1 / (1 + d.held / DIV.HOLD + Math.max(0, d.reached - 1) * DIV.RETURN);
}

/** A lowering act (teaching by hand). Never below FLOOR, and 0 stays 0. */
export function lower(d: DivState, n: number): void {
  if (!(n > 0) || d.v <= 0) return;
  d.v = Math.max(DIV.FLOOR, d.v - n * give(d));
  if (d.god && d.v < DIV.FALL) { d.god = false; d.held = 0; }
}

/** Time passing: stickiness builds while it sits at 100. */
export function tick(d: DivState, dt: number): void {
  if (d.god && d.v >= DIV.GOD) d.held += dt;
}

/** Set it outright (old saves, debug, scenarios). Reaching 100 counts as a return; dropping below FALL ends God. */
export function setDiv(d: DivState, v: number): void {
  d.v = Math.max(0, Math.min(DIV.GOD, Number.isFinite(v) ? v : 0));
  if (d.v >= DIV.GOD) reach(d);
  else if (d.god && d.v < DIV.FALL) { d.god = false; d.held = 0; }
}

/** From a save: its own state, or an old save's path (Ascendant is 100; a Wanderer keeps its number, short of God). */
export function divFromSave(s: { div?: Partial<DivState>; divergence?: number; path?: string } | undefined): DivState {
  const d = s?.div;
  if (d && typeof d.v === 'number') {
    return { v: Math.max(0, Math.min(DIV.GOD, d.v)), god: !!d.god, held: Math.max(0, d.held ?? 0), reached: Math.max(0, d.reached ?? (d.god ? 1 : 0)) };
  }
  if (s?.path === 'ascendant') return newDiv(DIV.GOD);
  return newDiv(Math.min(DIV.GOD - 1, Math.max(0, s?.divergence ?? 0)));
}
