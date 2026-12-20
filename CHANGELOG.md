# Changelog

What changed in Epoch, newest first.

## 2026-12-19

### Added
- **An opening scene.** You leap out of the gate onto the slope with your pack on your back. Once you are on your feet you
  shrug it off one shoulder, crouch, and set it on the grass beside you, then look out toward the valley. Then you have
  control and can open the pack to choose what to take, as before. Enter or Esc skips the scene.
- **The first tribe has more to say, each in their own way.** Seventeen new lines, said only when they are true: what they
  make of your shining coat the first time you talk (only if you wear it), the herd while it walks past, the dark
  before there is fire, the black wolf while it lives, the first fire while it burns.

### Fixed
- **The cave paintings are painted on the rock.** They were pictures on pale boards standing in the cave. Now the back
  of the cave is a curved face of pale limestone, going dark at the edges and overhead, and the tribe's story is on the
  stone: red ochre and charcoal, a stag in profile with a dark contour, small dancing and hunting figures, hands
  stencilled with blown pigment. The ancestors' hand prints are faded and flaked; what this tribe painted is fresh.
  The halls of the later lands paint the same way on their plaster.
- **Wolves look like wolves, not greyhounds.** A deep chest down to the elbows, a heavy ruff that hides the neck,
  the head carried forward at the height of the back, angled hind legs, thick furred legs and big paws, a bushy tail,
  and a grizzled grey coat with a dark saddle, tawny legs and a pale mask.
- **You can see into the cave.** Its mouth was a flat black cut-out. Now the rock walls and an earth floor catch the
  daylight at the opening and go dark further in, and a talk in front of it has the cave behind the faces, not a void.
- **Hands in red ochre on the boulders by the cave,** in clusters either side of the way in, where the light reaches. The old print was a red sticker floating
  in the opening, and you could not see it.
- **The black wolf is charcoal, not a hole in the picture.** It takes the sun and the dusk light.
- **Mist is mist.** On a mist morning you see about 40 m, not 300: the next stand of trees is a grey shape, and sky,
  cloud and the far hills are one grey (the mountains used to stand out against the sky behind the fog). The black
  wolf that comes to watch you in it stands where you can see it, and never in the camp, where the tribe would carry
  on as if it were not there.
- **Nobody walks through a conversation.** Others keep out of the picture between the camera and whoever you are
  talking to: they go round, stop short, or step aside if they were standing in it. Beside or behind the speaker is
  still theirs.
- **E talks to the one you are looking at** when two stand close, not the one a step nearer, and you can still talk to
  anyone in reach without looking straight at them.
- **They come for you when you fall.** Struck down in sight of the tribe, the nearest one or two shout and run to
  you, one crouches at your side while the other stands back, and whoever crouched is still beside you when you wake,
  then goes back to their day. Trees
  no longer hide your body from the camera above.
- **The cloak hangs like a pelt.** It was a smooth plate standing off the back like a shell. Now it lies on the
  shoulders and hangs from them to the top of the thigh, with a ragged hem and fur along its edges, fur side out like
  the rest of their clothes. Same for the tribe's cloaks.
- **Names sit just over heads,** following them down when someone crouches or kneels, not 70 cm above.
- **Ka only "edges toward you with a stick held out" when holding one.** Empty-handed, their hands are half raised.
- No sliver of sky at the top of the cave mouth.

## 2026-12-18

### Fixed
- **Dying no longer sends you back to the gate.** "Wake by the fire" gets you up again on the spot, nothing undone: beside
  the last fire you lit or stood by, or without one at the mouth of the tribe's shelter (they dragged you there), or,
  if you have not met them, where you fell. Half health, and whatever killed you backs off. The body buckles at the
  knees before it falls, and the HUD is gone under the death screen.
- **The gate scene is filmed from above the grass.** The camera sat inside the hill for the first four seconds.
- **A quieter first minute.** Shorter opening text (about 80 words instead of 143), no Awe/Divergence/Progress bars
  and only the six keys you need until you have met the tribe (Tab shows everything), nothing of the HUD behind the
  title or the gate, and no second ✓ toast for a goal the mission panel already strikes through.
- **E talks to the person you are looking at,** not whoever is nearest, and a fire pit you cannot build yet no longer
  gets in the way. People you walk up to stop and turn to you instead of strolling off.
- **They talk like people who know you.** Once you have met them, each has their own worry before the fire, and every
  one of them points at what is missing. Nobody says the same thing twice running.
- **The words match what you see.** Guards hold sticks out at you (not "stones raised" with sticks at their sides),
  hunters carry spears or sharpened sticks, and nobody "grips a rock" with empty hands.
- **Loading a save no longer breaks the opening.** Saved after being spotted, the tribe comes back out instead of
  hiding in the cave for good; saved before the black wolf's first hunt, it plays again instead of never happening.
- **Closing the tab mid-conversation keeps your progress.**
- The black wolf no longer drags someone out of the cave when you have never met them and are far away; from a
  distance you hear a scream, not "Hit it."
- The first day lasts twice as long: night fell two minutes after landing.
- A lunging wolf no longer passes through you.
- Names no longer show through trees.
- **Arms on the run look like running, not flailing.** They swing from the shoulder about 35° ahead and 30° behind
  (was 60° and 52°), the elbow held near a right angle, the hand coming up to the chest instead of the chin. Same for
  everyone who runs.

## 2026-12-17

### Fixed
- **A shorter stop when the next land takes over** at the bend in the canyon: 70 to 100 ms instead of 125 to 165 (the
  coast, about 180 instead of 220). The new land is drawn once instead of twice, and its grass grows in over a few
  frames, since there is none in the canyon to see.
- **No pale ragged line along the foot of the canyon walls.** It was a thin strip of sunlight leaking under the wall in
  shade.
- **No more canyons to nowhere.** Each land only has the canyons it really uses: no way in to the first land (you came
  through time), and no way on from the coast (it is the end of the world; the mountains to the north are unbroken). A
  canyon nobody is using is blocked by a rockfall a little way in. The way on is cleared after the years pass. Once you
  have walked out of the way in, rock comes down behind you: there is no going back.
- **The save doctor no longer appears behind you in the canyon.** It thought the far half of the canyon was outside the
  world and offered to put you back by the fire.
- **The cave no longer follows you across the world.** Only the valley has the cave and its hill. The Golden Hills have a
  round house of dry stone and reeds, Between the Rivers a whitewashed mud-brick elders' house, the Bright Coast a stone
  house. Each has its own inside, with the furs, the hearth and the tribe's story painted on the wall. Prompts, goals,
  the compass and the sound (no cave echo indoors) go with it.
- **Saves can no longer softlock on a missing job.** A town where everyone already had a job could never get a scribe (or
  farmer, ironsmith, soldier...), so the epoch could not go on. Anyone with a job can now be taught a new one and leaves
  the old one; the lesson says so ("stops being a Potter"). Only the last person doing a job the current goals still
  need is held back, and the option says why.
- Epoch I could lock the same way if nobody was left to become the firekeeper.
- People busy farming or tending the fire showed no lessons, with no reason given.

### Added
- **The save doctor.** When something in the game has gone wrong (nobody can learn the next job, broken numbers in your
  inventory or stats, you or a villager outside the world), a figure of light appears a few steps beside you. Walk up and
  face it (E): it says what is wrong in plain words and mends it, all at once or one thing at a time, then fades and
  autosaves. It is shown on the compass while it waits. When nothing is wrong it never comes.
- Damaged save files are repaired when they are read, instead of disappearing from the save list. The presence tells you
  what had to be repaired.
- **Craft menu.** C opens a list of everything you can make, what each takes and what you have; pick with 1-9 or a click.
  It stays open to make several in a row; C or Esc closes it. In a fight C still makes a spear at once.
- Talking to a worker: "Ask them to set down their work" and "Ask them to stop a moment".
- Favors: villagers come over and ask for something out in the land; it goes on the compass until you bring it back.
- Each epoch's ending is acted out by the people before the summary comes up.
- Finds shut in by thorn, reeds or fallen stone that open once the town has learned the right skill.
- **About.** A new button on the title screen and in the pause menu: what Epoch is, and this changelog, in the game.

### Removed
- **Stamina.** No bar and no limit: sprint, jump, dodge, heavy blows and blocks cost nothing. After a long sprint you
  breathe hard for a moment, only as a look.

## 2026-12-15

### Added
- **Walk to the next land through a crack in the mountains.** The next land is built while you walk the first half of a
  slot canyon and takes over at the bend, with you on the same step, under the same light and weather. No map and no
  black screen. The epoch's years count down over your head, and the land's name and title card come up as it opens out.
- The next land is built a little each frame while you are still playing the last one, on the same page, instead of a
  reload.
- Teaching goals say what to fetch (with counts and where), the Trust still to earn, or who to talk to, instead of only a
  Trust number.
- A proper README.

### Fixed
- The first night by the fire said "for the first time, the dark holds no terror" every night. Now it is said once per
  save, with a quieter line now and then.
- The potter goal said "teach" at 1 clay when it takes 2.

## 2026-12-14

### Added
- **Four lands to travel through**, one for each epoch so far.
- Raids and real fights.
- People walk round walls instead of into them.
- A favicon and app icons.

## 2026-12-13

### Added
- **Conversations** with a close camera, gestures and a strip of words.
- A quiet screen that hides what you do not need, and shows it all on Tab.
- Wolf packs that ring you and take turns, and can be read and punished.
- People rebuilt, with faces and fingers that move.
- First days that differ: the cornered tribesman, rain, mist, mammoths, night raids.
- Trees and bushes with real branches, needles and leaves.
- New building models made in Blender, and a reworked opening.
- The intro is drawn with the game's own light and effects, with real flames.

### Fixed
- Compass labels no longer overlap.
- No more black bands: no self-shading stripes on flat ground, no dark streaks or crack lines on bare, walkable rock.
- People in the city keep to the streets.

## 2026-12-12

### Added
- **Epoch IV, The Sea Raiders:** a walled city, iron, the shield wall, the raid, the burning archive, trade and the years
  after.
- **Sound and music**, all made in code, and a loading screen.
- Sky, textures, water, night and post effects.
- **A real fight:** quick and heavy blows, a dodge, impacts, and scenery that moves out of the camera's way.
- Birds, and people who find their way around things.
- Wolf, sabre-tooth and mammoth models made in Blender.
- Ice ages in the Epoch I time skip, and grass.
- **Pause menu, settings and full saves** with slots.
- Predators at night, and people who react when they see you and come over.
- You arrive outside the valley and walk in.
- A headless playtester that plays the game and reports what it saw.

### Changed
- The city is drawn with about a third of the draw calls.

## 2026-12-11

### Added
- Props, buildings and the intro's machines made in Blender, each with a simpler version for distance.
- **An animation pass:** opposite-arm walk, a real sprint, distinct work motions for every task, an overhand javelin throw
  and a lunging thrust, people who run, deer that gallop and watch.
- A 3D war intro that shows the war and the machine.
- A bigger world, physical hunting, paths that are earned rather than chosen, Envy and the rival.

### Changed
- Lighter characters: coats no longer stretch with the arm swing.
- Far faster drawing: static scenery merged in tiles with distance versions, simpler characters far away. Epoch III went
  from about 3,200 draw calls to about 1,000.

## 2026-12-10

### Added
- **The first playable version of Epoch.**
- **Epoch III, Marks in Clay:** the town's grain keeps vanishing until you invent writing. Stylus and clay tablets at
  the new storehouse, Scribe, Smith and Wheelwright lessons, copper ore and the potter's kiln, and a time skip to
  1,200 BCE that builds roads, a brick city wall and a temple or house of tablets from what was taught.
- Saves: reaching a new epoch saves, and the title screen offers Continue.
- The game is published on GitHub Pages.
