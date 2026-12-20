/**
 * Who the first tribe are and when they speak, for draft.mjs. Everything in here is SENT TO AN OUTSIDE MODEL: what the
 * tribe can see and nothing else. No plot, nothing about where the traveler comes from.
 *
 * `own` is what each of them already says in the game (Game.line), so drafts sound like the same person.
 */
export const PEOPLE = [
  { name: 'Ka', nature: 'The watcher. Wary, first to pick up a stick, listens at night.',
    own: ['The black one walks round the cave at night. I hear it breathe.', 'Stones in a ring. Old ones made it. Nobody remembers why.'] },
  { name: 'Mira', nature: 'Notices plants and small useful things. Direct, quick to respect courage.',
    own: ['Dry grass by the water, the long yellow kind. It cracks when you bend it.', 'You stood in front of the wolf. Nobody does that.'] },
  { name: 'Tor', nature: 'Works with stones, hands always cut. Blunt, practical, a bit grumpy.',
    own: ['The grey stones by the rocks to the west bite your fingers. Sharp.', 'Sticks under the trees. Always sticks. What do you want with them?'] },
  { name: 'Ena', nature: 'Looks after the little ones. Tired, gentle, watches faces.',
    own: ['At night the little ones cry with cold. We lie close. It is not enough.', 'You look at the stone ring a lot. What do you see in it?'] },
  { name: 'Bru', nature: 'Remembers things and tells them. Slow, teasing.',
    own: ['Once, lightning hit a tree on the hill. It was hot for days. Then it went out, and we were cold again.', 'Your hands are soft. You do not dig. What do you do?'] },
  { name: 'Lio', nature: 'Curious about what is over the ridge. Asks questions, jokes when afraid.',
    own: ['The wolf does not fear us. It fears nothing. Maybe nothing.', 'You came from over the ridge. Is it warm there?'] },
];

/** `fire: false`: the tribe has never made fire yet, so nobody may speak of it. */
export const MOMENTS = [
  { id: 'stranger', fire: false, when: 'Day. A stranger in a shining coat has just walked up. They have never met.' },
  { id: 'curious', fire: false, when: 'Day. They know the stranger a little now and walk over to ask them something.' },
  { id: 'night', fire: false, when: 'Night, dark and cold. The tribe is at the mouth of its cave. Wolves are somewhere near.' },
  { id: 'wolf', fire: false, when: 'Day. A big black wolf has been hunting people. It dragged one of the tribe by the arm, who lived (not the stranger).' },
  { id: 'hungry', fire: false, when: 'Day. Food is nearly gone. The deer outran the hunters again; they only have sharpened sticks.' },
  { id: 'rain', fire: false, when: 'Day. Cold rain on the valley.' },
  { id: 'herd', fire: false, when: 'Day. A herd of huge animals is walking past to the water. Nobody hunts those.' },
  { id: 'firelit', fire: true, when: 'The stranger has just struck two stones together and made fire for the tribe, the first they have ever had. It is burning in the stone ring.' },
];
