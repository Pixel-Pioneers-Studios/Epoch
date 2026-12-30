import type { Snapshot } from './game';
import { LOCALE } from './lang';
import { ROUTE_NAME, divFromSave, route } from './divergence';
import { ERAS, eraTitle, isEpoch } from './epochs';

/** Save slots in localStorage: one autosave, one quicksave and three manual slots. */
export type SlotId = 'auto' | 'quick' | '1' | '2' | '3';
export const SLOTS: SlotId[] = ['auto', 'quick', '1', '2', '3'];
export const MANUAL: SlotId[] = ['1', '2', '3'];
export const SLOT_NAME: Record<SlotId, string> = { auto: 'Autosave', quick: 'Quicksave', 1: 'Slot 1', 2: 'Slot 2', 3: 'Slot 3' };

const key = (id: SlotId) => `epoch.slot.${id}`;
/** Set before a reload to load this slot on boot (loading mid-game rebuilds the valley from scratch). */
export const PENDING_LOAD = 'epoch.pendingLoad';

function valid(s: unknown): s is Snapshot {
  const x = s as Snapshot | null;
  return !!x && x.v === 2 && isEpoch(x.epoch)
    && (!!x.base?.div || x.path === 'wanderer' || x.path === 'ascendant') && Array.isArray(x.npcs) && typeof x.inv === 'object';
}

/**
 * The save doctor's first pass, on the file itself: fill in whatever a save is missing or has garbled, so a damaged file
 * still loads instead of vanishing from the list. What it had to do is kept in `torn`, for the presence to tell you
 * (src/doctor.ts). Anything without an epoch and a path is past saving.
 */
export function mend(raw: unknown): Snapshot | null {
  if (!raw || typeof raw !== 'object') return null;
  const x = raw as Record<string, unknown> & Partial<Snapshot>;
  const epoch = Number(x.epoch);
  if (!isEpoch(epoch)) return null;
  const torn: string[] = [];
  const num = (v: unknown, d: number) => (typeof v === 'number' && Number.isFinite(v) ? v : d);
  const fix = <T>(what: string, ok: boolean, v: T): T | undefined => { if (ok) return undefined; torn.push(what); return v; };
  x.epoch = epoch;
  // The route is in base.div; saves from before it have a path at the top instead (src/divergence.ts reads either).
  const routed = !!x.base && typeof x.base === 'object' && typeof x.base.div?.v === 'number';
  if (!routed && x.path !== 'wanderer' && x.path !== 'ascendant') x.path = fix('your route', false, 'wanderer')!;
  if (x.v !== 2) x.v = 2;
  x.savedAt = num(x.savedAt, 0);
  x.playTime = num(x.playTime, 0);
  x.day = num(x.day, 1);
  x.phase = num(x.phase, 0.2);
  if (!Array.isArray(x.npcs)) x.npcs = fix('the people', false, [])!;
  x.npcs = x.npcs.filter((n) => n && typeof n === 'object').map((n) => ({
    ...n, role: typeof n.role === 'string' ? n.role : 'none', hp: num(n.hp, 100), x: num(n.x, NaN), z: num(n.z, NaN),
    knowsFire: !!n.knowsFire, cloaked: !!n.cloaked, talked: !!n.talked,
  }));
  if (!x.inv || typeof x.inv !== 'object') x.inv = fix('what you carried', false, {} as Snapshot['inv'])!;
  const p = x.player as Partial<Snapshot['player']> | undefined;
  if (!p || typeof p !== 'object') torn.push('where you stood');
  x.player = { x: num(p?.x, 0), z: num(p?.z, 8), face: num(p?.face, 0), pitch: num(p?.pitch, 0), hp: num(p?.hp, 100), dressed: p?.dressed === 'hide' ? 'hide' : 'coat' };
  if (!x.stats || typeof x.stats !== 'object') x.stats = fix('what the town remembered', false, {})!;
  if (!x.flags || typeof x.flags !== 'object') x.flags = fix('what had happened', false, {})!;
  if (!Array.isArray(x.done)) x.done = [];
  if (!Array.isArray(x.huts)) x.huts = [];
  if (!Array.isArray(x.fields)) x.fields = [];
  x.pots = num(x.pots, 0);
  x.carts = num(x.carts, 0);
  if (x.pack !== null && !Array.isArray(x.pack)) x.pack = null;
  if (!x.base || typeof x.base !== 'object') {
    torn.push('how this age began');
    x.base = { epoch: x.epoch, path: x.path, divergence: 0, dependence: 0, progress: [], roles: x.npcs.map((n) => n.role) };
  }
  x.base.epoch = x.epoch;
  x.base.path ??= x.path;
  x.base.div = divFromSave(x.base);
  if (!Array.isArray(x.base.progress)) x.base.progress = [];
  if (!Array.isArray(x.base.roles)) x.base.roles = [];
  x.torn = torn.length ? torn : undefined;
  return valid(x) ? x : null;
}

export function readSlot(id: SlotId): Snapshot | null {
  try {
    return mend(JSON.parse(localStorage.getItem(key(id)) ?? 'null'));
  } catch { return null; }
}

export function writeSlot(id: SlotId, s: Snapshot): boolean {
  try { localStorage.setItem(key(id), JSON.stringify(s)); return true; } catch { return false; }
}

export function deleteSlot(id: SlotId): void { localStorage.removeItem(key(id)); }

/** The most recently written slot, for Continue. */
export function latestSlot(): { id: SlotId; snap: Snapshot } | null {
  let best: { id: SlotId; snap: Snapshot } | null = null;
  for (const id of SLOTS) {
    const snap = readSlot(id);
    if (snap && (!best || snap.savedAt > best.snap.savedAt)) best = { id, snap };
  }
  return best;
}

export function parseImport(text: string): Snapshot | null {
  try {
    return mend(JSON.parse(text));
  } catch { return null; }
}

export function download(s: Snapshot): void {
  const blob = new Blob([JSON.stringify(s, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `epoch-${ERAS[s.epoch].roman}-day${s.day}-${new Date(s.savedAt).toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function describe(s: Snapshot): { title: string; detail: string } {
  const mins = Math.floor(s.playTime / 60);
  const time = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
  const when = new Date(s.savedAt);
  const today = when.toDateString() === new Date().toDateString();
  const stamp = today ? when.toLocaleTimeString(LOCALE, { hour: 'numeric', minute: '2-digit' })
    : when.toLocaleDateString(LOCALE, { month: 'short', day: 'numeric' });
  return {
    title: eraTitle(s.epoch),
    detail: `Day ${s.day} · ${ROUTE_NAME[route(divFromSave({ ...s.base, path: s.base?.path ?? s.path }))]} · played ${time} · saved ${stamp}`,
  };
}
