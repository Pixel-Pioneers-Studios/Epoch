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
 */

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
}

export const emptyRecord = (): SovereignRecord => ({
  saves: { hide: 0, sight: 0, tribe: 0 }, armed: [], learning: null, learnedAt: 0, encounters: 0, last: null, used: [], hits: [],
});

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
