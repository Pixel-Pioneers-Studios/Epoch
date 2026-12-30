/**
 * Sovereign's record (PLAN.md section 4): what he has learned about you, kept in the save and carried from epoch to epoch.
 * He does not forget. Nothing here is drawn or heard; the chases, signs and lines that use it read it through this API.
 *
 * The rules, as agreed:
 * - He counts which of the three tricks save you: hiding, breaking line of sight, running to the tribe.
 * - A trick is countered once it has saved you twice. He counters the one you use most, one change at a time.
 * - You see him learn it before the counter comes: a trick he is learning shows its sign for one whole encounter, and
 *   is armed at the start of the one after (see `encounter`). Learned while you escape, the sign shows the next time
 *   he comes; learned as he arms another, it shows at once.
 * - A drive-off move works once, ever.
 * - Sabotage goes after whatever you protect least, and never the same thing twice running.
 *
 * What he does depends on the route (divergence.ts, PLAN.md section 4). He keeps count of the uses of technology that
 * people saw (`seen`), and when he last answered one (`answer`): `nextComing` says from which day he may come again.
 * - No technology: he never comes to fight or spoil. He comes to talk, once in each epoch (`talked`).
 * - The first seen use: the night after it he comes once more only to talk, and it is the last time (`marked`).
 * - Neutral: he comes only after a seen use he has not answered, the day after it at the soonest, and the higher
 *   Divergence is, the shorter he waits between two comings (`cadence`).
 * - God: sooner (the same day) and more often (every day), and he no longer waits for a new use.
 */
import type { Route } from './divergence';

export type Trick = 'hide' | 'sight' | 'tribe';
export const TRICKS: readonly Trick[] = ['hide', 'sight', 'tribe'];
/** Saves by one trick before he counters it. */
export const COUNTER_AT = 2;

/** Ways to drive him off. Each age adds its own; any name is kept, these are the first. */
export type DriveOff = 'fire' | 'water' | 'cliff' | 'gate' | (string & {});
/** Things he spoils. Any name is kept, these are the first. */
export type Target = 'fire' | 'meat' | 'shaft' | 'water' | (string & {});

export interface SabotageHit { t: Target; epoch: number; fixed: boolean }

/** The record as it is saved (in SaveData.sovereign). */
export interface SovereignRecord {
  /** How many times each trick has saved you. */
  saves: Record<Trick, number>;
  /** Countered tricks, in the order he armed them. */
  armed: Trick[];
  /** The trick he is learning now, and the first encounter its sign shows in. */
  learning: Trick | null;
  learnedAt: number;
  /** Encounters so far: each time he comes for you. */
  encounters: number;
  /** The trick that saved you last (breaks a tie for "the one you use most"). */
  last: Trick | null;
  /** Drive-off moves used, in order. */
  used: DriveOff[];
  /** Every sabotage, in order, and whether it was put right. */
  hits: SabotageHit[];
  /** Uses of technology that people saw, and how many of them he had seen when he last came for one. */
  uses: number;
  answered: number;
  /** When the first and the latest seen use were (epoch and day), or null. */
  firstUse: { epoch: number; day: number } | null;
  lastUse: { epoch: number; day: number } | null;
  /** Epochs he has come to talk in, on the No-technology route. */
  talked: number[];
  /** He has come the night after the first seen use: the last time he only talked. */
  marked: boolean;
}

/** Days he waits after a seen use before he comes, and the least days between two comings; null: he never comes to fight. */
export function cadence(route: Route, v: number): { wait: number; gap: number } | null {
  if (route === 'none') return null;
  if (route === 'god') return { wait: 0, gap: 1 };
  return { wait: 1, gap: v < 34 ? 3 : v < 67 ? 2 : 1 };
}

export const emptyRecord = (): SovereignRecord => ({
  saves: { hide: 0, sight: 0, tribe: 0 }, armed: [], learning: null, learnedAt: 0, encounters: 0, last: null, used: [], hits: [],
  uses: 0, answered: 0, firstUse: null, lastUse: null, talked: [], marked: false,
});
const when = (v: unknown): { epoch: number; day: number } | null => {
  const w = v as { epoch?: unknown; day?: unknown } | null;
  return w && typeof w === 'object' && typeof w.epoch === 'number' && typeof w.day === 'number' ? { epoch: count(w.epoch), day: count(w.day) } : null;
};

const isTrick = (v: unknown): v is Trick => TRICKS.includes(v as Trick);
const count = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

/** Whatever a save holds (nothing, for one from before he existed; anything, for a damaged one) as a sound record. */
export function readRecord(raw: unknown): SovereignRecord {
  const r = emptyRecord();
  if (!raw || typeof raw !== 'object') return r;
  const x = raw as Partial<Record<keyof SovereignRecord, unknown>>;
  const s = (x.saves ?? {}) as Record<string, unknown>;
  for (const k of TRICKS) r.saves[k] = count(s[k]);
  if (Array.isArray(x.armed)) for (const k of x.armed) if (isTrick(k) && !r.armed.includes(k)) r.armed.push(k);
  r.learning = isTrick(x.learning) && !r.armed.includes(x.learning) ? x.learning : null;
  r.encounters = count(x.encounters);
  r.learnedAt = Math.min(count(x.learnedAt), r.encounters + 1);
  r.last = isTrick(x.last) ? x.last : null;
  if (Array.isArray(x.used)) for (const m of x.used) if (typeof m === 'string' && !r.used.includes(m)) r.used.push(m);
  if (Array.isArray(x.hits)) {
    for (const h of x.hits as Partial<SabotageHit>[]) {
      if (h && typeof h.t === 'string') r.hits.push({ t: h.t, epoch: count(h.epoch), fixed: !!h.fixed });
    }
  }
  r.uses = count(x.uses);
  r.answered = Math.min(count(x.answered), r.uses);
  r.firstUse = r.uses ? when(x.firstUse) : null;
  r.lastUse = r.uses ? when(x.lastUse) ?? r.firstUse : null;
  if (Array.isArray(x.talked)) for (const e of x.talked) if (typeof e === 'number' && !r.talked.includes(e)) r.talked.push(e);
  r.marked = !!x.marked;
  return r;
}

export class Sovereign {
  rec: SovereignRecord;
  /** Called after every change to the record; the game writes it into the epoch's checkpoint (Game.keepRecord). */
  onChange: (() => void) | null;
  constructor(raw?: unknown, onChange: (() => void) | null = null) { this.rec = readRecord(raw); this.onChange = onChange; }
  private changed(): void { this.onChange?.(); }

  /** A copy to put in a save. */
  save(): SovereignRecord { return readRecord(JSON.parse(JSON.stringify(this.rec))); }

  /* ---------------------------------------------------------- the tricks */

  /** He has come for you again. A trick learned in an earlier encounter, its sign already seen, is countered from now on. */
  encounter(): void {
    const r = this.rec;
    r.encounters++;
    if (r.learning && r.encounters > r.learnedAt) {
      r.armed.push(r.learning);
      r.learning = null;
      this.learnNext(r.encounters);
    }
    this.changed();
  }

  /** A trick has just saved you. */
  saved(by: Trick): void {
    this.rec.saves[by]++;
    this.rec.last = by;
    this.learnNext(this.rec.encounters + 1);
    this.changed();
  }

  /** If he is learning nothing, take up the most-used trick that has saved you often enough and is not yet countered. */
  private learnNext(signFrom: number): void {
    const r = this.rec;
    if (r.learning) return;
    const due = TRICKS.filter((k) => !r.armed.includes(k) && r.saves[k] >= COUNTER_AT);
    if (!due.length) return;
    due.sort((a, b) => r.saves[b] - r.saves[a] || (b === r.last ? 1 : 0) - (a === r.last ? 1 : 0));
    r.learning = due[0];
    r.learnedAt = signFrom;
  }

  /** Is this trick countered (he comes into the cave, watches from high ground, draws the tribe away)? */
  countered(k: Trick): boolean { return this.rec.armed.includes(k); }
  /** The trick he is learning now, whose sign should show this encounter, or null. */
  get learning(): Trick | null { return this.rec.learning; }
  get armed(): readonly Trick[] { return this.rec.armed; }

  /* ---------------------------------------------------------- driving him off */

  /** Has this move been used on him? */
  usedOn(m: DriveOff): boolean { return this.rec.used.includes(m); }
  /** Try to drive him off with `m`. True the first time ever; after that it fails, and he says so. */
  driveOff(m: DriveOff): boolean {
    if (this.usedOn(m)) return false;
    this.rec.used.push(m);
    this.changed();
    return true;
  }

  /* ---------------------------------------------------------- the route: what brings him */

  /** People saw you use technology (Game.diverge). */
  seen(epoch: number, day: number): void {
    const r = this.rec;
    r.uses++;
    r.lastUse = { epoch, day };
    r.firstUse ??= { epoch, day };
    this.changed();
  }
  /** He has come for what he saw (a sabotage, a chase). */
  answer(): void { this.rec.answered = this.rec.uses; this.changed(); }
  /** Is there a use that brings him? On God any use ever does; on Neutral only one he has not yet answered. */
  provoked(route: Route): boolean {
    const r = this.rec;
    return route === 'god' ? r.uses > 0 : route === 'neutral' && r.uses > r.answered;
  }
  /**
   * The first day of `epoch` he may come to spoil or hunt, or -1 if nothing brings him. `last`: the day he last came in
   * this epoch (-1 if not yet); `floor`: the earliest day the epoch allows. A use in an earlier epoch counts from its start.
   */
  nextComing(route: Route, v: number, epoch: number, last: number, floor: number): number {
    const c = cadence(route, v);
    if (!c || !this.provoked(route)) return -1;
    const u = this.rec.lastUse, use = u && u.epoch === epoch ? u.day + c.wait : 0;
    return Math.max(floor, use, last >= 0 ? last + c.gap : 0);
  }
  /** He came to talk in `epoch` (No technology). */
  talk(epoch: number): void { if (!this.rec.talked.includes(epoch)) this.rec.talked.push(epoch); this.changed(); }
  /** He came the night after the first seen use. */
  mark(): void { this.rec.marked = true; this.changed(); }

  /* ---------------------------------------------------------- sabotage */

  /** He has spoiled `t` in `epoch`. */
  hit(t: Target, epoch: number): void { this.rec.hits.push({ t, epoch, fixed: false }); this.changed(); }
  /** You put `t` right: the oldest open hit on it. False if nothing of that name was open. */
  fix(t: Target): boolean {
    const h = this.rec.hits.find((x) => x.t === t && !x.fixed);
    if (!h) return false;
    h.fixed = true;
    this.changed();
    return true;
  }
  /** Hits still waiting to be put right. */
  open(): SabotageHit[] { return this.rec.hits.filter((h) => !h.fixed); }
  /** What he spoiled last, which he will not spoil again next. */
  get lastHit(): Target | null { return this.rec.hits.at(-1)?.t ?? null; }
  /**
   * What he goes after next, from `options` with how well each is guarded (lower is less): the least guarded, never the
   * one he hit last. Null if there is nothing else.
   */
  pick(options: { t: Target; guard: number }[]): Target | null {
    const ok = options.filter((o) => o.t !== this.lastHit);
    if (!ok.length) return null;
    return ok.reduce((a, b) => (b.guard < a.guard ? b : a)).t;
  }
}
