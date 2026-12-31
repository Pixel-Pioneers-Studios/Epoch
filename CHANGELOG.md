# Changelog

What changed in Epoch, newest first.

## 0.3.0, 2026-12-30

The third build on itch.io (pushed 2026-12-30), from everything below since 0.2.0 (2026-12-29).

### Added
- Divergence now sets your route. It starts at 0, where the route is No technology, and only goes up when people see you use something from 2879: the lighter at the fire with someone near, the flare of the wrist link when you meet someone, or a skill put in through the link. Teaching by hand brings it down again, though never back to 0. At 100 the route is God, and it holds there for a while once you reach it; anywhere between is Neutral. The bar in the corner and the summary after each epoch name the route, and you're told when you become a god and when you're a person again. This replaces the Wanderer and Ascendant paths; an old Ascendant save loads as God.
- Epoch I's pack holds a palm-sized kit from 2879: med patches, a stun bolt and a cutter. Take it or leave it in the pack. With it on your belt, F offers the quick way beside the hand way on E: a patch on a bite, on someone down in a fight or on someone sick in the plague; a bolt on a wolf, sabre-tooth or raider; the cutter on sticks, flint and ore. Each is quicker, and people see it. Anyone who saw a use won't learn that craft from you for the rest of the epoch, and a seen use raises Divergence. In Epoch III's chase the bolt and the cutter each drive the man in the dark off once.
- The still man talks. On No technology he comes up behind you once a night in each of Epochs I to III, when you are alone in the dark, and asks about the people: why they feed the elders, why nobody takes more than their share of the grain, how a town that argues all day still fires the kiln together. The night after the first time anyone sees you use 2879 technology, on any route, he comes once more and tells you that from now on he comes for what you give them.
- On No technology, with the kit on you, he tests you. When a patch would save someone near you, he stands at the edge of sight and watches your hands. Use it and you leave the route. Hold back and he leaves, and at your next talk he tells you he was watching.
- On God, the longer you stay at 100 the more Oren takes for himself, one step at a time: the best cut at the fire, the elder's place by it (after that the talk menu reads colder: "Let them speak", "Send them off"), a stun bolt for someone who stands in his way and says so, and in the plague he keeps the patches for himself.
- Sovereign has a theme of his own, in three forms: a sparse hint whenever he is about, his whole two-minute theme once each time he speaks to you or spares you, and a ticking chase while he hunts you. Unlike the tribe's music it keeps exact time and uses notes outside their scale. Once you have seen the flicker of him, the camp tune sometimes bends toward his motif. OST.md lists the tracks planned next.
- Epoch I has a score: four themes that are one piece in four moods. Day in camp is a bone flute over knocked sticks, night at the fire is the tribe humming over a slow skin drum, the hunt rises with the chase and falls away when it ends, and the years build up as the settlement grows. They change on the beat, never cut, and leave long silences.
- At night, with the first fire lit, the tribe sits round it: on the ground, on their heels, or with their hands out to the flames. They look up when you walk in from the dark or a wolf howls, then turn back to the fire.

### Changed
- How often the man in the dark comes depends on your route. On No technology he never comes to fight. On Neutral he waits a day after a seen use, then comes every three, two or one days as Divergence rises; on God he comes every night. In Epoch II he spoils only what came from 2879 technology (meat from a spear given through the link, a fire lit with the lighter), and in Epoch III he only hunts you after seen uses. Neither starts before his marked talk.
- After Epoch I the game says "the people", not "the tribe". The arrival note says the link in your arm was built to last until 2879, and the intro no longer says you live through every year in between.
- The game's models download about a third of the size (44 MB to 14 MB; the itch build zip from 28.6 MB to 12.1 MB), so it opens sooner on a slow connection. They look the same.

### Fixed
- Epoch III: when the man in the dark catches you, the town now really does forget the last skill you put in through the link. Before, it forgot nothing.
- In Safari and other WebKit browsers, the pale patch of light on the cave floor by the mouth no longer has red, green and blue specks in it.
- In Safari and other WebKit browsers, breath at dawn, snowflakes, the time gate's glow, firelight glows and smoke in the cutscenes no longer have red, green, blue or magenta specks in their soft edges.
- After the first wolf, while the person you saved walks you home, the compass points to the tribe, not to sticks for a fire.
- Townspeople who stop to stare at you no longer stand in among the oxen while they are yoked or loaded.
- A dog guarding its person against wolves stops every few steps to stand and stare at them, instead of trotting along looking the other way.
- The floor of the mountain pass is a dry stream bed of gravel, grit and scree, not one flat grey.

## 0.2.0, 2026-12-29

The second build on itch.io (pushed 2026-12-29, build #2973221), from everything below since 0.1.0 (2026-12-22).

### Fixed
- Mouse look in Safari and other WebKit browsers: a click on the game always asks for the mouse, and if the browser says no, the game tells you to click it.

## 2026-12-26

### Added
- Automatic quality, on by default: when the game runs slowly it lowers resolution, shadows and effects one step at a time, and raises them again after a long spell of smooth play. Choosing any of those settings by hand turns it off.
- Epoch III: the man in the dark learns. A trick that has saved you twice stops working, and you see it coming the night before. Hide in a house and he follows you to the door, stands there, and speaks through it; his prints stay on the doorstep. The next time he comes in after you, though while he searches the far wall you can slip out past him. Lose him behind a house and you see him on a flat roof, looking down; the next time he climbs up and spots you over the roofs, but he is slow to come down. Run to the townspeople and a cry draws two of them off into the dark, where nobody is; the next time it draws off everyone near you, though it starts him far off, and whoever came back from it will not go again.
- He says one cold line when he gets close, in English and Spanish: "That worked one time. It won't work twice."
- Epoch III: once in the epoch, with the blow up that would kill you, the man in the dark holds it. His arm stays up, his body flickers, and he lowers it and walks away.
- Epoch III: if he catches you, the town forgets the last skill you taught this epoch, and divergence goes up. The one who forgot meets you when you wake. You can teach it again, and the epoch can still be finished.
- Epoch III: townspeople who see him stop, stare at him and back away, and nobody comes over to chat while he is out there.
- Epoch III: two ways to drive the man in the dark off, each of which works once ever. With him coming at you by the kiln, fling its live coals at him; or get out past him while he searches a house, and bar the door on him. The first time, his human form breaks, something tall and plated shows for a moment where he stood, and he is gone for the night. Try the same thing again and it fails, and he tells you so.

### Changed
- The first seconds after landing show one thing at a time: the note about your pack waits until you have clicked into the game, and walking before that click still shows the walk hint, ticked.
- The first wolf teaches. The black wolf on the slope crouches longer before its first four springs at you, waits longer between them and bites less deep, so a new player can read the hint, see what it means and do it. Each hint stays up long enough to read. After those four it fights like any wolf, and other wolves are unchanged.
- The year and day in the top corner have a soft dark backing and a firmer outline, so they read on a bright sky.
- The intro no longer stops for a moment as it cuts to the street and to the sky, and the first seconds after it stutter less.
- Epoch III: his prints at a door now show at night, dark hollows with a pale rim of pressed mud.

### Fixed
- While you talk to someone, walls, beams and huts beside you no longer turn speckled and half see-through. Only what stands between the camera and the two of you fades now.
- Automatic quality no longer mistakes a screen capped at 30 fps (battery saver, some laptops) for a slow machine. A step down is kept only if it makes frames at least 10% faster; if no step does, they are all undone and you keep the quality you chose. Sharpness is given back the same way.
- Epoch III, the barred door: the bar now rests on two pegs across the real doorway of whichever house or hut he is in, and what shows of him is in the doorway itself, behind the bar. His arms and head no longer come through the wall.
- At the first feast, someone standing between you and the fire no longer takes the E key ("Talk") from "Share the feast".
- Epoch II: the trail left by the man who spoils the village's things no longer runs through the palisade, over to where you can't follow, and the grain basket no longer stands in the mouth of the elders' shelter. A trail runs over a field if it has to, and is shorter rather than unwalkable.

### Changed
- The first hint, "look around", now says to click the game first while the mouse isn't captured yet, for example after watching the whole intro without touching anything. Before, moving the mouse did nothing and the hint just sat there.

## 2026-12-25

### Added
- The itch.io build's title has a small "Leave feedback" link to the game's itch page (in Spanish too).
- Epoch III: on some nights a man comes out of the dark. He watches you from range, standing dead still while you look at him, then runs you down, faster than you can run. Three things lose him: going into a house, getting out of his sight, or getting among people. He remembers which one saved you. Caught, you die the usual way.

### Changed
- On a short screen (a small laptop, or the game embedded at 960x540) the whole title menu fits without scrolling. "Watch the intro" sits on one line with the other small links.
- A first visit gets to the title sooner: it downloads 30 MB instead of 43 MB first (on a 10 Mbit/s line, the title shows after about 25 s instead of 36 s). The animals, buildings and clothes of the later epochs come in the background while you play Epoch I.
- You can no longer sleep through the epochs on the furs. They let the years pass only once every step of the mission is done and half the goals after it (three at most). Sharing bread baked from two wild grains no longer counts as the feast. The goal list keeps showing the steps you skipped.
- The walk through the mountain pass no longer stops for a moment when the next land is ready. The next land is built, its shaders compiled and its first frames drawn while you walk the first half, so at the bend the game only switches over. Your stride carries on across the bend.
- Oxen let out of the yoke for the night no longer lie down in a hut's or the store's doorway.
- Townspeople no longer stand about in among the ox team: not between the oxen while the yoke goes on, nor between the oxen and the cart while sacks are loaded and unloaded. If the cart draws up where someone is standing, they move off.

## 2026-12-23

### Changed
- Epoch II: the village now has a spear shaft on a trestle, a stone-lined water hole and a tall grain basket, and Sovereign can spoil each: the shaft cut dead flat with its pointed half stood upright at the end of a straight groove, the water fouled under a scum with a ruled edge and its stones stacked by a square pit, the grain poured in a thin line to a perfect cone. The village finds each and tells you; follow the trail, bring back what he left and put it right.
- Epoch I: the dead deer's blood pool under its throat is larger, so it shows round the neck instead of hiding under it.
- Sovereign no longer forgets what he learned when you die and go on: the tricks he has seen, the moves that drove him off and what he spoiled are all kept, and in Epoch II a meat rack or fire he spoiled before you died is still spoiled when you go on.
- Loading an older Epoch V save no longer leaves carts parked in front of the store door, where they could wall the ox team in: they are wheeled round to the side of the store.
- Epoch I: the still figure now stands late in the dusk, as the sky darkens, out on the open slope with grass behind him instead of among the pines. The tribe's "for the first time, the dark holds no terror" line no longer comes on the night you saw him; it waits for a night without him.
- Epoch I: the still figure at dusk now stands some 50 m out from the fire, dark against the evening light, where you can see he is a man and not a speck. The gate's flicker now shows from the camp instead of behind a pine, and the uneaten deer has its dark stain under the throat.
- When a hut wall stands beside the yoke, the cart driver yokes the oxen from the open side instead of standing a minute against the wall, and the oxen no longer graze where the driver can't get to their heads.
- The ox team no longer stands at the yoke for up to a minute some mornings: the oxen graze on the near side of the store, and the driver walks along the cart to them instead of round the building.
- In the white city the cart driver no longer walks into the side of the standing cart on the way out to the oxen and stands there half a minute before the yoke goes on.
- The game starts a little faster: one 3 MB model (the stranger's) is no longer fetched until he first appears.

### Added
- Epoch II: somebody spoils what you guard least, never the same thing twice running. One day the meat rack is down, its
  pole cut through with one flat cut and the strips dragged off over the grass, each exactly four paces from the last.
  Another, the fire is out, the ash raked in dead-straight lines and its brands dragged off and laid in a row. The village
  finds it and tells you; follow the trail, bring back what was taken and put it right.
- Epoch I: once the tribe has a fire, something is out there. One night a ring of cold light like your gate flickers on the
  far slope. On the mornings after, the tribe finds a burnt ring, boot prints that came to the edge of the firelight, and a
  deer killed with one straight cut and left uneaten, and comes to tell you. Then at dusk a still figure stands on the ridge
  watching the fire while the birds fall silent. Go towards him and he is gone.
- At dawn you can see people's breath in the cold air, a small cloud every few seconds.
- Birds will not stay near a certain stranger: they leave the ground and trees around him and fall silent, and the song
  comes back a few seconds after he has gone. Dogs that see him square up, head low, and bark at him from a few metres off,
  staying by their owners.

### Fixed
- In towns with an ox team, people no longer walk into the standing oxen or cart and push against them all
  evening. They go round, and the driver still comes in close to work at the team.
- A dog backing away from a wolf now really backs away. Before, it crept slowly towards it.
- In the city, the ox team no longer gets stuck by the store when other carts are parked round its door, and is no
  longer still yoked and out on the road at night. Carts and new buildings now keep off the ground in front of the store door.
- People sent somewhere through the city streets (to the burning house of tablets, or to fetch water for the sick) no longer
  stop dead at some street corners and stand there. The scribe now always runs to the burning house of tablets, as the
  message says.
- The ox driver no longer ends up stuck behind the cart in narrow lanes, trailing the team with nobody at the oxen's
  heads. The oxen wait while they squeeze past to the front.
- The ox cart no longer makes a long trip round to a field right next to the store. Those sacks are carried over by hand.

## 2026-12-22

### Added
- **The game in Spanish.** Choose the language at the top of Settings, on the title page or in the middle of a game. If your browser
  is in Spanish, the game starts in Spanish by itself.
- **Epoch V: The Plague Inside the Walls.** 430 BCE, a white city by the sea. The enemy burns the farms outside, everybody is
  packed in behind the wall, and then a ship brings the sickness in. Teach a physician, build a fever ward, bring the sick to it, and find
  out which of three wells is making people ill.
- **A crossing by ship.** At the end of Epoch IV you walk out along the pier, go aboard, and sail into the fog. The new age is
  on the other side of it.
- **A city that wants somebody to blame.** Stand up on the voting hill and talk the crowd round. If they vote against you, they will
  hear you again the next day.
- **Behind the walls, or out to fight.** The guard asks what the city should do about the army outside. Go out with them at first light and
  break the siege, or stay in and take in more people than there is room for.
- **The years to 48 BCE.** The city loses its war and has to pull down its own wall. Then an empire arrives, with a road, ships and
  warehouses. The library and the aqueduct are only built if you taught for them.
- **A burnt olive tree.** Somebody inside the walls would like to know if it is quite dead.
- **Dogs that warn you.** From the second epoch on, people keep dogs. When a wolf comes near, the dog is up, stiff-legged and barking
  toward it, while the wolf is still a long way off.
- **Goats you can herd.** Walk behind them and they go ahead of you, keeping together. Some days one strays: the herder
  counts on their fingers and comes up short, and thanks you if you bring it back. At dusk they go home and lie down.
- **Oxen that pull the cart.** From the third epoch on, once there is a cart, a driver brings a pair in, lays the yoke on them and
  walks them out to the fields and back to the store with the sacks. At night they are unyoked and lie down.
- **Hitting an animal is noticed.** It cries out, goats and dogs run, and somebody shouts at you. If you are living as one
  of them, it costs you Trust.

### Changed
- **The first wolf waits until you have had time for your pack.** Nobody screams while you are still reading it. Once
  somebody does, the pack stays shut until it is over.

### Fixed
- In Epoch IV's raid, the man with the torch no longer stands and trades blows with you for good if you block his way and do not
  fight back, which kept the raid, and the night, from ever ending. He cuts at you, then shoves past. If he can get no closer to the
  house of tablets for 25 seconds, he throws the torch down and runs for his ship.
- A spear or stone you throw no longer passes straight through dogs, goats and oxen. It hits them and drops, and somebody will have something to
  say about it.
- Whoever comes to kill you out of envy now carries a weapon of their own age: a stone, a club, a copper axe or an iron sword. Before, they
  came at you with a lump of copper.
- The ox team goes home at dusk. With an empty cart it turns round, and it no longer sets out late in the day. (In a walled city whose
  fields are all far away, it can still be out late.)
- You can't get stuck for good between houses, trees and carts any more. If you keep pushing and there's no way out, you squeeze through the
  narrowest gap after about half a second. The town wall still holds.
- When animals stand close together, your blow lands on the nearest one. It used to land on whichever the game had listed first.
- The oxen get to the yoke sooner in the morning. They no longer rest behind a house with a long walk round, and the cart isn't
  parked with its yoke inside a wall.
- Houses from the third epoch on have paintings of their own time on the wall: grain, pots, clay tablets and the kiln, not tents and a deer hunt.
- While you talk to someone, people bound for the far side of the picture go round behind you. Before, some reached the edge of
  the shot and stepped back and forth on the spot until the talk ended.
- **The pause where the canyon opens onto the coast is shorter.** About a third of it went on getting the new land's lighting
  ready, and that now happens on the walk through.
  It is shorter again: the coast is now also drawn once, out of sight, while you walk, so the switch doesn't have to.
- **Urgent messages come one after another, in order**, instead of pushing each other off the screen.
- Killed by wolves in daylight, you are no longer told it happened in the dark. If it was the black wolf, the game says so.
- You are no longer told to look around, or that you need a spear, in the middle of a fight.
- In the fourth epoch, the one who envies you is seen with the priests, instead of turning a sharp stone over in their
  hands as if it were still the Stone Age.
- Somebody sick you had sent to the fever ward could stop in a tight corner and stand there for good. They now find their way out.
- A last message from the land you left no longer comes up in the one you arrive in.
- Messages at the top of the screen keep clear of your goals on smaller screens.
- The ending's title no longer pushes your results off the bottom of the screen.
- A dog that barks, or a goat that cries out, while walking no longer jerks its legs.

## 2026-12-21

### Added
- **The game teaches you its controls as you need them.** One at a time: look, walk and run on the slope, strike and spring
  aside at the first wolf, guard once you hold something to guard with, crouch and throw at the first deer. The first few
  blows you are being taught to avoid come slowly. Each hint goes once you have done it. T turns them off; Settings has
  them too.
- **Send feedback**, in the pause menu and when you die. It opens a form on GitHub with where you were already filled in.

## 2026-12-20

### Added
- **The spear is a weapon now, and throwing is its own button.** Click thrusts, hold for a heavy thrust, and a click never throws
  your spear away. Hold the right button to draw back, and dots show where it will fly, further the longer you hold. Let go
  to throw, or click to think better of it. With no spear you throw a flint.
- **Spear or club.** Two sticks make a club (C), and X changes between them. The spear reaches further but is slower to come
  back, and too close only its shaft hits. The club is quick and short.
- **You hold the spear in both hands in a fight**, and in one when you are walking.
- **Turn a blow aside.** Raise your guard (R) just as it lands: no harm done, time slows, and they are left wide open.
- **Spears stick in what they hit.** They fall out of the living and stay in the dead. A mark shows where yours is, and walking
  over it picks it up.
- Your body turns onto whoever a blow is for. A point going in sounds different from a club, and so do wood and stone.
- **The first spear, the first meat and the first feast each get their moment.** Make your first spear and the craft menu
  gets out of the way, a few notes play, and one or two of the tribe walk over to look at the point. Cook the first
  meat and those nearby come to the fire. At the first feast you eat too, instead of standing there holding a spear.
- **Music waits for people.** Alone in the first land there is only wind and birds. The flute comes in when you first
  meet someone.

### Changed
- Right click used to raise your guard. That is R now, except with the sword and shield, where right click still guards in a fight.

### Fixed
- **Wolves circle you properly.** One whose place in the ring was behind you tried to cut straight through and trod on the spot.
- **E talks to the person you are looking at**, not the sticks lying beside them.
- **You cannot walk through people.** You are stopped at arm's length and slip round them, and they give way if they
  walk into you. Being inside someone also used to hide the prompt to talk to them.
- **The raider with the torch no longer goes home early.** If the line had broken and the looters left with their grain,
  he turned back with them as if he had been beaten. Now he goes on to the house of tablets.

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
