/**
 * The epochs: which there are, what they are called and which years they cover. Everything that depends on the epoch number
 * takes it from here.
 *
 * Adding one: give it a number in `EpochNo` and an entry in ERAS, and the compiler lists every other table that needs one
 * (its land, its raiders, how it is set up and how it ends). It can then be played with ?epoch=N in development, but nobody
 * walks into it from the epoch before until LAST_EPOCH reaches it.
 */
export type EpochNo = 1 | 2 | 3 | 4 | 5;
/** An epoch that comes after another one, so it starts from what that one left. */
export type LaterEpoch = Exclude<EpochNo, 1>;

/** How far the story can be played from start to end. Raise it only when the next epoch can be finished. */
export const LAST_EPOCH: EpochNo = 5;

interface Era { roman: string; name: string; year: string; /** Years BCE: when it opens, and where living through the years leads. */ from: number; to: number }
export const ERAS: Record<EpochNo, Era> = {
  1: { roman: 'I', name: 'Spark', year: 'c. 800,000 BCE', from: 800_000, to: 10_000 },
  2: { roman: 'II', name: 'The First Harvest', year: 'c. 10,000 BCE', from: 10_000, to: 3_500 },
  3: { roman: 'III', name: 'Marks in Clay', year: 'c. 3,500 BCE', from: 3_500, to: 1_177 },
  4: { roman: 'IV', name: 'The Sea Raiders', year: 'c. 1177 BCE', from: 1_177, to: 430 },
  5: { roman: 'V', name: 'The Plague Inside the Walls', year: '430 BCE', from: 430, to: 48 },
};

export const isEpoch = (n: unknown): n is EpochNo => typeof n === 'number' && Object.hasOwn(ERAS, n);
export const isLater = (n: unknown): n is LaterEpoch => isEpoch(n) && n > 1;
/** "Epoch IV — The Sea Raiders". */
export const eraTitle = (n: EpochNo): string => `Epoch ${ERAS[n].roman} — ${ERAS[n].name}`;
/** The epoch the people move on to after `n`, if the story goes on. */
export const nextEra = (n: EpochNo): LaterEpoch | null => { const m = n + 1; return n < LAST_EPOCH && isLater(m) ? m : null; };
/** The years that pass on the way into epoch `n`. */
export const yearsInto = (n: number): [number, number] => { const was = n - 1; return isEpoch(was) ? [ERAS[was].from, ERAS[was].to] : [0, 0]; };
