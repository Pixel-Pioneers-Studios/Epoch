/**
 * Automatic quality (the `autoQuality` setting, on unless the player has chosen a quality by hand): when frames keep coming
 * slowly, it gives up one thing at a time below what the player chose, and takes it back only after a long spell with time
 * to spare. Post.pace already trades a little sharpness frame by frame; this is the slower, bigger step behind it.
 *
 * A step down is kept only if frames then come clearly faster (10%), alone or with the steps below it, tried one more at a time
 * (on a machine slow in its processor, a smaller shadow map or plainer effects gain nothing, and no shadows at all do): if none
 * helps, as at a frame cap (30 fps on battery), all of them are undone and the player keeps the quality they chose.
 *
 * One for the page: a new land is a new Game, and the machine is the same one.
 */
import type { Settings } from './settings';

/** What is drawn at a level: a cap on the pixel ratio, and the shadows and effects. */
export interface Look { resolution: number; shadows: Settings['shadows']; effects: Settings['effects'] }

/** Too slow: frames averaging more than this over a window (about 45 a second). */
const SLOW_MS = 22;
/** Room to spare: a window averaging under this counts towards stepping back up. */
const EASY_MS = 13;
/** How long a window is, in real milliseconds of frames. */
const WINDOW_MS = 2000;
/** Slow windows in a row before a step down: one bad window can be a new land coming into view. */
const SLOW_RUN = 2;
/** Easy windows in a row before a step up: a minute. */
const EASY_RUN = 30;
/** A step down this soon after a step up means the step up was wrong: no more steps up this visit. */
const REGRET_MS = 30000;
/** A step down counts only if the frames after it are at least this much faster: a screen capped at 30 fps looks slow at any quality. */
const HELPED = 0.9;

export class AutoQuality {
  /** How many steps below the player's choice (0: as chosen). */
  level = 0;
  /** Set once a step up had to be taken back: from then on it only ever goes down. */
  settled = false;
  /** What happened, for playtests: [real ms, level]. */
  readonly log: [number, number][] = [];
  /** Set once a step down did not make frames faster (a frame cap, or the slowness is elsewhere): it was undone, and no more steps down this visit. */
  capped = false;
  /** Each step down's trial, for playtests: [mean ms before, mean ms after]. */
  readonly tried: [number, number][] = [];
  /**
   * Steps down on trial: the mean of the window before the first of them, windows still to skip (the first one holds the change
   * itself), and how many steps are on trial (one, and one more each time those alone did not help).
   */
  private trial: { before: number; wait: number; steps: number } | null = null;
  /** A step down is on trial: what is drawn now may yet be undone. */
  get trying(): boolean { return !!this.trial; }
  private sum = 0;
  private n = 0;
  private slow = 0;
  private easy = 0;
  private upAt = -Infinity;
  private clock = 0;

  /** The steps below `s`, in order, each the look after giving up one more thing. Steps that would change nothing are left out. */
  ladder(s: Settings, dpr = devicePixelRatio): Look[] {
    const out: Look[] = [];
    let at: Look = { resolution: Math.min(dpr, s.resolution), shadows: s.shadows, effects: s.effects };
    const add = (patch: Partial<Look>) => {
      const next = { ...at, ...patch };
      if (next.resolution !== at.resolution || next.shadows !== at.shadows || next.effects !== at.effects) out.push(at = next);
    };
    // Pixels first: on a sharp screen they cost the most and are missed the least.
    if (at.resolution > 1.5) add({ resolution: 1.5 });
    if (at.resolution > 1) add({ resolution: 1 });
    if (at.shadows === 'high') add({ shadows: 'low' });
    if (at.effects === 'high') add({ effects: 'low' });
    if (at.shadows !== 'off') add({ shadows: 'off' });
    add({ resolution: Math.min(at.resolution, 0.75) });
    return out;
  }

  /** What to draw with: the player's choice, or below it. */
  look(s: Settings): Look {
    const base: Look = { resolution: Math.min(devicePixelRatio, s.resolution), shadows: s.shadows, effects: s.effects };
    if (!s.autoQuality || !this.level) return base;
    const steps = this.ladder(s);
    return steps[Math.min(this.level, steps.length) - 1] ?? base;
  }

  /**
   * Told how long a frame really took (ms, from one frame's start to the next). `sharp`: Post.pace is drawing at full sharpness, so
   * there is no trouble it is hiding.
   * Returns true when the level has changed and the look must be applied again.
   */
  feed(ms: number, s: Settings, sharp: boolean): boolean {
    if (!s.autoQuality) { this.sum = this.n = this.slow = this.easy = 0; return false; }
    if (ms > 120) return false; // a hidden tab, a load: says nothing about drawing
    this.clock += ms;
    this.sum += ms;
    this.n++;
    if (this.sum < WINDOW_MS) return false;
    const mean = this.sum / this.n;
    this.sum = this.n = 0;
    if (this.trial) {
      if (this.trial.wait-- > 0) return false;
      const { before, steps } = this.trial;
      this.trial = null;
      this.tried.push([Math.round(before * 10) / 10, Math.round(mean * 10) / 10]);
      if (mean > before * HELPED) {
        this.slow = this.easy = 0;
        // A step can be too small to show (a smaller shadow map on a machine slow in its processor): try the next one with it.
        if (this.level < this.ladder(s).length) {
          this.trial = { before, wait: 1, steps: steps + 1 };
          return this.set(this.level + 1);
        }
        // The bottom and still no faster (a frame cap): undo all that was tried, and no more steps down this visit.
        this.capped = this.settled = true;
        return this.set(this.level - steps);
      }
    }
    if (mean > SLOW_MS) {
      this.easy = 0;
      if (this.capped) return false;
      if (++this.slow < SLOW_RUN || this.level >= this.ladder(s).length) return false;
      this.slow = 0;
      // Taking back a step up is known to help (it was slow there before); any other step down has to prove it did.
      if (this.clock - this.upAt < REGRET_MS) this.settled = true;
      else this.trial = { before: mean, wait: 1, steps: 1 };
      return this.set(this.level + 1);
    }
    this.slow = 0;
    if (mean < EASY_MS && sharp && this.level > 0 && !this.settled) {
      if (++this.easy < EASY_RUN) return false;
      this.easy = 0;
      this.upAt = this.clock;
      return this.set(this.level - 1);
    }
    if (mean >= EASY_MS) this.easy = 0;
    return false;
  }

  /** Back to the player's choice and a clean slate (they chose by hand, or turned it back on). */
  reset(): void {
    this.level = 0; this.settled = this.capped = false; this.trial = null; this.sum = this.n = this.slow = this.easy = 0; this.upAt = -Infinity;
  }

  private set(level: number): boolean {
    this.level = level;
    this.log.push([Math.round(this.clock), level]);
    return true;
  }
}

export const quality = new AutoQuality();
