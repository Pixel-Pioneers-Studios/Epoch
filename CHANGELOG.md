# Changelog

What changed in Epoch, newest first.

## 2026-12-18

### Fixed
- **Arms on the run look like running, not flailing.** They swing from the shoulder about 35° ahead and 30° behind
  (was 60° and 52°), the elbow held near a right angle, the hand coming up to the chest instead of the chin. Same for
  everyone who runs.

## 2026-12-17

### Fixed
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
