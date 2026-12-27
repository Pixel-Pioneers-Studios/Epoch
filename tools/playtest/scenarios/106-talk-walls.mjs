import { talkBesideWall } from '../talkwall.mjs';

/** Talking beside a hut in Epoch I: the hut's wall at your shoulder stays whole; behind it, the camera sees you through it. */
export default {
  about: `Epoch I, by day. You stand just outside a hut, its wall at your shoulder, and someone talks to you. Expect the talk
camera's picture to show the wall whole, not speckled half see-through (before the fix the fade while talking was a 4.5 m
wide column, so walls beside you went too). Then the camera is put behind the hut looking at you: the wall is between, so
it must fade round you and you must show through it.`,
  async run(t) { await talkBesideWall(t, 'hut', 'Epoch I hut'); },
};
