import { talkBesideWall } from '../talkwall.mjs';

/** Talking beside a house in Epoch III's town: the brick wall at your shoulder stays whole; behind it, it fades. */
export default {
  about: `Epoch III, by day, in the town. You stand just outside a house, its wall at your shoulder, and someone talks to
you. Expect the talk camera's picture to show the wall whole, not speckled (before the fix the talking fade was 4.5 m wide).
Then the camera is put behind the house looking at you: the wall is between, so it must fade and you must show through it.`,
  query: 'epoch=3',
  async run(t) { await talkBesideWall(t, 'town', 'Epoch III street'); },
};
