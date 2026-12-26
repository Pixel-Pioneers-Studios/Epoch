/**
 * The tutorial: your own controls, one at a time, at the moment each is first any use, and gone once you have done it.
 * There is no training level. The slope teaches walking, the black wolf fighting, the first deer crouching and throwing.
 *
 * What you have learned is remembered on this computer, not in the save: a second new game does not teach it again.
 * Anything you do before being told counts as known.
 */
import { settings, setSettings } from './settings';
import type { ArmName } from './fight';

/** What the game tells it each frame. */
export interface Moment {
  /** In control: nothing playing out, nobody talking, no menu. */
  free: boolean;
  epoch: number;
  yaw: number;
  moving: boolean; running: boolean; crouching: boolean;
  fight: boolean;
  /** Nearest thing that means you harm, metres. */
  foe: number;
  /** 0..1 into the nearest blow coming at you, 0 if there is none. */
  windup: number;
  arm: ArmName;
  striking: boolean; heavy: boolean; dodging: boolean; guarding: boolean; throwing: boolean;
  hp: number;
  /** You carry something that treats a wound. */
  remedy: boolean;
  spear: number; club: number; stick: number; flint: number;
  /** Nearest living deer, metres. */
  deer: number;
  met: boolean;
  hunters: number;
  /** The mouse is the game's (pointer lock): until it is, moving it turns nothing, so the look hint asks for a click first. */
  locked: boolean;
  pressed(k: string): boolean;
  held(k: string): boolean;
}

interface Step {
  id: string; key: string; text: string;
  when(m: Moment): boolean;
  did(m: Moment): boolean;
  /** Seconds of doing it before it counts (0: once is enough). */
  hold?: number;
  /** Not before these are known. */
  after?: string[];
  /** The world slows while the blow comes, to give you time to read. */
  slow?: boolean;
  /** Said another way at this moment (a key that does nothing yet). */
  say?(m: Moment): { key: string; text: string } | null;
}

const armed = (m: Moment) => m.arm === 'spear' || m.arm === 'club' || m.arm === 'sword';

/** First match wins, so what cannot wait is at the top. */
export const STEPS: Step[] = [
  { id: 'dodge', key: 'Space', text: 'spring aside, <b>now</b>', slow: true, when: (m) => m.windup > 0.45, did: (m) => m.dodging },
  { id: 'guard', key: 'R', text: 'raise your guard, just as it lands', slow: true, after: ['dodge'], when: (m) => armed(m) && m.windup > 0.45, did: (m) => m.guarding && m.fight },
  { id: 'strike', key: 'Click', text: 'strike', when: (m) => m.fight && m.foe < 7, did: (m) => m.striking },
  { id: 'heavy', key: 'Hold click', text: 'draw back for a heavy blow', after: ['strike', 'dodge'], when: (m) => m.fight && m.foe < 7 && m.windup === 0, did: (m) => m.heavy },
  { id: 'look', key: 'Mouse', text: 'look around', hold: 0.5, when: (m) => m.epoch === 1 && !m.fight, did: () => false,
    say: (m) => (m.locked ? null : { key: 'Click', text: 'the game, then move the mouse to look around' }) },
  { id: 'move', key: 'W A S D', text: 'walk', hold: 0.8, when: (m) => m.epoch === 1 && !m.fight, did: (m) => m.moving },
  { id: 'run', key: 'Shift', text: 'hold it to run', hold: 0.6, after: ['move'], when: (m) => m.moving && !m.fight, did: (m) => m.running },
  { id: 'heal', key: 'V', text: 'treat your wounds', when: (m) => !m.fight && m.hp < 75 && m.remedy, did: (m) => m.pressed('v') && m.remedy },
  { id: 'crouch', key: 'Q', text: 'crouch, and the deer will not hear you', when: (m) => !m.fight && m.deer < 24, did: (m) => m.crouching },
  { id: 'throw', key: 'Hold right click', text: 'aim, then let go to throw', after: ['crouch'], when: (m) => !m.fight && m.deer < 18 && m.spear + m.flint > 0, did: (m) => m.throwing },
  { id: 'craft', key: 'C', text: 'make a spear from your stick and flint', when: (m) => !m.fight && m.spear === 0 && m.stick > 0 && m.flint > 0, did: (m) => m.spear > 0 },
  { id: 'swap', key: 'X', text: 'change between spear and club', when: (m) => m.spear > 0 && m.club > 0 && m.windup === 0, did: (m) => m.pressed('x') && m.club > 0 },
  { id: 'tab', key: 'Hold Tab', text: 'see your goals and what you carry', after: ['move'], when: (m) => m.met && !m.fight, did: (m) => m.held('tab') },
  { id: 'hunt', key: 'H', text: 'send your hunters out', when: (m) => !m.fight && m.hunters > 0, did: (m) => m.pressed('h') && m.hunters > 0 },
];

const KEY = 'epoch.learned';
/** Shown this long without being done, it is let go: you have read it. */
const PATIENCE = 22;
/** Blows that come slowly before you are on your own. */
const SLOW_TRIES = 3;

function recall(): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]') as string[]); } catch { return new Set(); }
}
/** Teach everything again. */
export function forget(): void { try { localStorage.removeItem(KEY); } catch { /* private mode */ } }

export class Tutor {
  private known = recall();
  private now: Step | null = null;
  private shown = new Map<string, number>();
  private doing = new Map<string, number>();
  private tries = new Map<string, number>();
  private coming = false;
  /** Seconds the tick stays up, then a breath before the next one. */
  private tickT = 0; private rest = 0;
  private lastYaw: number | null = null;
  /** Seconds since the last fight: a foe drawing back for a moment is not the time to be told how to look around. */
  private calm = 9;
  /** This blow has taught its lesson: the next one waits for the next blow. */
  private spent = false;
  private wasOn = settings.tutorial;
  private html = '';
  private m: Moment | null = null;

  knows(id: string): boolean { return this.known.has(id); }
  /** What it is teaching at this moment. */
  get step(): string | null { return this.now?.id ?? null; }
  /** Begin again from nothing (the setting switched back on). */
  reset(): void { forget(); this.known.clear(); this.shown.clear(); this.doing.clear(); this.tries.clear(); this.now = null; }

  private learn(id: string): void {
    this.known.add(id);
    try { localStorage.setItem(KEY, JSON.stringify([...this.known])); } catch { /* private mode */ }
  }

  /** Once a frame, in real seconds. Returns how fast the world should run: 1, or less while a blow is being taught. */
  update(m: Moment, dt: number): number {
    this.m = m;
    const turned = this.lastYaw === null ? 0 : Math.abs(m.yaw - this.lastYaw);
    this.lastYaw = m.yaw;
    this.calm = m.fight ? 0 : this.calm + dt;
    if (settings.tutorial !== this.wasOn) { this.wasOn = settings.tutorial; if (this.wasOn) this.reset(); }
    if (m.windup === 0) this.spent = false;
    if (!m.free) { this.draw(''); return 1; }
    if (this.now && m.pressed('t') && settings.tutorial) { setSettings({ tutorial: false }); this.now = null; this.draw(''); return 1; }
    for (const s of STEPS) {
      if (this.known.has(s.id)) continue;
      const doing = s.id === 'look' ? turned > 0.002 : s.did(m);
      if (!doing) continue;
      const t = (this.doing.get(s.id) ?? 0) + dt;
      this.doing.set(s.id, t);
      if (t < (s.hold ?? 0)) continue;
      this.learn(s.id);
      if (s.slow && m.windup > 0) this.spent = true;
      if (this.now === s) this.tickT = 0.9;
      // Walking before the mouse is captured: the walk is learned while the click hint has the screen, and would never be shown.
      // Show it there and then, ticked, so the keys are seen once.
      else if (s.id === 'move' && !m.locked && settings.tutorial && !m.fight) { this.now = s; this.tickT = 1.4; }
    }
    if (!settings.tutorial) { this.now = null; this.draw(''); return 1; }

    const open = (s: Step) => !this.known.has(s.id) && (m.fight || s.slow || this.calm > 1.5) && (s.after ?? []).every((a) => this.known.has(a)) && s.when(m);
    const urgent = this.spent ? undefined : STEPS.find((s) => s.slow && open(s));
    if (this.tickT > 0 && !urgent) {
      if ((this.tickT -= dt) <= 0) { this.now = null; this.rest = 0.7; }
      this.draw(this.now ? this.row(this.now, true) : '');
      return 1;
    }
    this.rest -= dt;
    const next = urgent ?? STEPS.find((s) => !s.slow && open(s)) ?? null;
    if (next !== this.now && (urgent || this.rest <= 0 || !next)) { this.now = next; this.tickT = 0; }
    const s = this.now;
    this.draw(s ? this.row(s, false) : '');
    if (!s) { this.coming = false; return 1; }
    if (!s.slow) {
      const t = (this.shown.get(s.id) ?? 0) + dt;
      this.shown.set(s.id, t);
      if (t > PATIENCE) { this.learn(s.id); this.now = null; this.rest = 2; }
      this.coming = false;
      return 1;
    }
    if (!this.coming) { this.coming = true; this.tries.set(s.id, (this.tries.get(s.id) ?? 0) + 1); }
    if (this.tries.get(s.id)! > SLOW_TRIES) { this.learn(s.id); this.now = null; return 1; }
    return 0.2;
  }

  private row(s: Step, done: boolean): string {
    const { key, text } = (!done && this.m && s.say?.(this.m)) || s;
    return `<div class="tutor-row${done ? ' done' : ''}${s.slow ? ' urgent' : ''}"><kbd>${key}</kbd><span>${text}</span>${done ? '<i>✓</i>' : ''}</div>`
      + (done || s.slow ? '' : '<small><kbd>T</kbd> no more hints</small>');
  }

  private draw(html: string): void {
    if (html === this.html) return;
    this.html = html;
    const el = document.getElementById('tutor');
    if (el) el.innerHTML = html;
  }
}
