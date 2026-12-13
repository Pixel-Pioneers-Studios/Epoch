import type { Snapshot } from './game';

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
  return !!x && x.v === 2 && (x.epoch === 1 || x.epoch === 2 || x.epoch === 3 || x.epoch === 4)
    && (x.path === 'wanderer' || x.path === 'ascendant') && Array.isArray(x.npcs) && typeof x.inv === 'object';
}

export function readSlot(id: SlotId): Snapshot | null {
  try {
    const s = JSON.parse(localStorage.getItem(key(id)) ?? 'null');
    return valid(s) ? s : null;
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
    const s = JSON.parse(text);
    return valid(s) ? s : null;
  } catch { return null; }
}

export function download(s: Snapshot): void {
  const blob = new Blob([JSON.stringify(s, null, 1)], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `epoch-${ROMAN[s.epoch]}-day${s.day}-${new Date(s.savedAt).toISOString().slice(0, 10)}.json`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export const ROMAN = ['', 'I', 'II', 'III', 'IV'];
const ERA = ['', 'Spark', 'The First Harvest', 'Marks in Clay', 'The Sea Raiders'];

export function describe(s: Snapshot): { title: string; detail: string } {
  const mins = Math.floor(s.playTime / 60);
  const time = mins >= 60 ? `${Math.floor(mins / 60)}h ${mins % 60}m` : `${mins}m`;
  const when = new Date(s.savedAt);
  const today = when.toDateString() === new Date().toDateString();
  const stamp = today ? when.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    : when.toLocaleDateString([], { month: 'short', day: 'numeric' });
  return {
    title: `Epoch ${ROMAN[s.epoch]} — ${ERA[s.epoch]}`,
    detail: `Day ${s.day} · ${s.path === 'ascendant' ? 'Ascendant' : 'Wanderer'} · played ${time} · saved ${stamp}`,
  };
}
