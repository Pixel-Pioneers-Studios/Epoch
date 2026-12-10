# Epoch devlog

## 2026-12-09

### Done today

**Story and time travel**
- Time travel is now one-way and happens once. The machine in 2879 sends you back to c. 800,000 BCE, and you live
  through every year after that. There's no hopping between eras. The intro's arrival line says so.
- Eras end with a **time skip**: years count down (800,000 to 10,000 BCE), days pass gently (no strobing), and the
  narration changes with your path (Wanderer leaves and returns as a stranger; Ascendant stays a living god).
- You choose when to skip, by resting on the furs inside the cave. A confirm box lists what's still undone.

**Teaching**
- Every skill is taught the same way: pick a student, they follow you (👀), you **demonstrate first** (hold E), then they
  try and you **coach** 3 steps with a timing bar (E when the marker is in gold; the zone shrinks each step).
- Each step has a mistake that fits the skill (knuckles on the flint, spear held like a club, hide worn as a hat, etc.).
- Wanderer: +8 Trust for a clean lesson, +4 with mistakes. Ascendant: can instead "Bestow in a vision" (instant,
  more Dependence).
- Skills: making fire → Firekeeper, hunting with a spear → Hunter, working hides → Hide-worker,
  building shelters → Builder.

**More to do in Epoch I**
- The feast no longer ends the era, and it can be repeated.
- **Food** goes down over time. Hunters go hunting on their own when it's low and cook the meat if the tribe knows fire.
- **Hides** come from hunts. The Hide-worker makes **cloaks** (they show on the character model), and cloaked
  tribes sleep warm without a fire.
- The **Builder** puts up huts around camp (up to 4 during the era).
- Optional goals after the feast: fire for everyone, 2 hunters, hide-working, shelters, cloak everyone, food ≥ 70.
- Fire knowledge spreads on its own more slowly (every 90s), so teaching still matters.

**Timelapse**
- During the time skip the settlement grows on screen, built only from what the tribe learned:
  shelters → about 16 huts and villagers, hides → drying racks, fire known by 3+ people → extra hearths,
  shelters + 2 hunters → a palisade that goes up stake by stake (2 instanced meshes).
- The camera pulls back as the village grows. Skipping early still builds everything, and the end screen orbits the village.

**Interiors and loading**
- Fade-to-black transition (`Game.transition`): fade in → swap places → warm shaders → fade out.
- Going inside detaches the outdoor world from the scene (draw calls dropped from about 1,600 to about 124).
  Interiors are built when you enter and fully disposed when you leave (`src/interiors.ts`).
- **Cave**: hearth, sleeping furs (the time-skip trigger), painted slabs showing what the tribe lived through
  (handprints, fire, hunt, huts, cloaks; on the Ascendant path, you crowned in light).
- **Huts**: every hut can be entered, and each has a small hearth, furs and spears inside.
- Interiors have no front wall or roof, so the camera can see in.

**Camera** (replaced later the same day)
- Now an always-on over-the-shoulder aim camera, modelled on Getaway City's mouse-aim view
  (`Pixel-Pioneers-Arcade/games/getaway-city/game.js`, `aim3`). Pointer lock is grabbed automatically (on start, after dialogues, on any key/click; Esc frees it until the next key/click); the mouse turns
  you (yaw) and pitches the view, WASD walks/strafes relative to the view (backpedal 0.65×, strafe 0.85×, run only forward),
  and you always face where you look. FOV 55 in play (orbit shots reset to 40).
- Camera pulls in in front of trees, rocks and huts (`World.blocksView`) and the back/side walls indoors (front stays open).
  Scroll still zooms. Dialogues free the cursor; picking an answer by click grabs it again. Esc frees it.
- Constants (`CAM_DIST`, `CAM_DIST_IN`, `CAM_SHOULDER`, `CAM_EYE_Y`, `CAM_FOV`, `CAM_SENS`, `PITCH_MIN/MAX`) at the top of `game.ts`.
- Checked in Nimbus via `window.epoch` (outdoor two yaws, cave both ways, movement direction). Pointer lock itself not tested by hand.

**Intro**
- The opening cutscene plays once per browser (`localStorage['epoch.introSeen']`, set when it finishes or is skipped). Clear that key to see it again.

### Ideas pinned for later
- **Large, fully explorable kingdoms** in later epochs. Stream the outdoor world in chunks around the player, and
  use the interior system for shops, forges and halls.
- **The timelapse keeps scaling**: camp → village (built) → town → city → kingdom, always built from what you taught.
- Make objects between the camera and the player see-through, so huts and trees stop blocking the view now
  that the camera is lower.
- Wolves at night as a threat that fire and hunters push back.
- Berries/roots gathering as a second food source.
- Visible aging during the time skip (original tribe greys and is replaced by descendants).
- Painting your own cave wall (record knowledge so less is lost across the skip).

### Next steps
1. **Playtest Epoch I live** with keyboard. Today's testing stepped the game in code and looked at captured
   frames. Check coaching difficulty, food drain (0.09/s), auto-hunt cadence, builder timer (45s), and
   whether the new camera angle feels right indoors (only checked outdoors on screen).
2. Make huts and trees that block the player see-through (lower camera makes this more noticeable).
3. Start **Epoch II: The First Harvest** (c. 10,000 BCE). Carry over the state (village size, skills,
   Divergence), add farming as the next set of lessons, and make the end-of-era timelapse grow a farming town.
4. Prototype chunk streaming on a larger map before building the first kingdom epoch.
5. Add sound for lessons and the time skip (the intro already has a small WebAudio synth in `cutscene.ts`).

## 2026-12-09 (evening): Epoch II

### Done
- **Epoch II — The First Harvest** is playable. "Continue" on the Epoch I summary fades into c. 10,000 BCE in the same
  valley: huts, palisade, racks and villagers from the timelapse stay. The first tribe is replaced by 8 descendants
  (`TRIBE2`) who inherit one firekeeper, up to 2 hunters, a hide-worker and a builder. Fire knowledge carries if 3+ knew it,
  and cloaks carry if there was a hide-worker. Wanderer Trust resets to 15 (stranger again); Ascendant gets +5 Dependence.
- New pickups: wild grain (meadow edge) and clay (west rocks) (`World.addHarvestPickups`). New items: grain, clay,
  digging stick (C: stick + flint; C again makes a spear), flatbread.
- **Fields** (`M.makeField`): two instanced meshes per plot, which go from green to gold as they grow (`GROW_TIME` 90s).
  Break new ground in the meadow (hold E, 3 grain), harvest when ripe (+5), resow empty plots. Fields are "soft"
  colliders (`World.soft`): you can walk through them, but buildings avoid them.
- New lessons with coaching steps: sowing → Farmer (Trust 25), grinding & baking → Baker (35, after the first harvest),
  pottery → Potter (45, needs 2 clay). Hunters can be retrained as farmers.
- Village economy: farmers walk out (`farm` task) to harvest/resow/break new fields into the **grain store**. The Baker
  turns 2 grain into +16 food every 20s. With no baker, porridge gives +8 when food < 40. The Potter fires pots (cap 10 + 5/pot).
- Bake flatbread at the fire (2 grain); sharing it is the Epoch II "feast" that unlocks resting in the cave.
- New cave paintings: fields and pots. Epoch II has its own dialogue lines (`line2`).
- **Timelapse 10,000 → 3,500 BCE**: fields spread out from the village with seasons cycling, huts are replaced by
  mud-brick houses, granaries, ovens, pots and villagers appear; the camera pulls back further. There is a separate Epoch II summary.
- Dev shortcut: `?epoch=2` (optional `&path=ascendant`) fakes a solid Epoch I and jumps straight in.
- Tested in headless Chrome over CDP (Nimbus was unresponsive): start state, planting, the lesson, harvest, baking, the feast,
  the time skip, the I→II handoff through the button, and both summaries. Not played by hand.

### Ideas pinned
- Deer raiding ripe fields at night → fences, and a reason to keep hunters.
- Goats/sheep herding as an Epoch II optional lesson.
- Clay tablets for counting grain as the hook into Epoch III (writing).
- Save Epoch I outcome to localStorage so Epoch II can be resumed after a reload.

### Next steps
1. Playtest Epoch II by hand: is 90s growth too slow? Check grain/food balance and how often farmers act (14s).
2. Save/continue between epochs (currently a reload means replaying Epoch I, or using `?epoch=2`).
3. Epoch III (writing / bronze, c. 3,500 BCE): first town and chunk streaming.
4. Wheat heads read a bit like spear tips; try elongated ellipsoids.

## 2026-12-09 (night): Real character models

### Done
- **Characters are now real rigged models built in Blender** (`art/build_models.py`, Blender 5.3 headless):
  `blender -b --factory-startup -P art/build_models.py -- public/models [preview_dir] [only,names]`.
  Outputs `public/models/{traveler,tribe_m,tribe_f,deer_stag,deer_doe}.glb` (~4 MB total).
- How they're made: bodies sculpted from metaballs (muscle-shaped ellipsoids blend at joints), converted and decimated;
  faces have sockets, lids, lips, nose, ears, brow strips; clothing/hair are inflated "shells" cut by planes with frayed hems
  and noise; belts/trims/straps are ribbons ray-cast onto the coat. Ray-traced AO and paint (lips, blush, deer markings) are
  baked into vertex colours. Clothing copies weights from the nearest body vertices; skirts/coats blend toward the hips so hems swing as one piece.
- New people: female tribe body (hide dress, long hair) used when `beard` is false; male has beard/loincloth/pelt;
  cloak is a hidden mesh on every tribe model (`M.addCloak(rig, color)` replaces `makeCloak`). Deer: stag (antlers) and doe, 50/50.
- Runtime (`models.ts`): `loadCharacters()` is awaited in `main.ts` before `new Game`. `instance()` clones a GLB and
  creates proxy Groups (`legL`, `kneeR`, `armR`, `head`, …) that keep the old rig's meaning; bones follow them in an
  `updateMatrixWorld` override, so `animateHuman` and deer code are unchanged. Held items mount on `hand.R`.
  Deer lower legs fold automatically from the upper-leg swing.
- Materials: smooth Lambert × vertex colours, tinted per character (skin/hair/fur/cloak); shells are double-sided with
  `shadowSide = BackSide` (fixes banded shadow acne). Shared geometry is flagged `userData.shared` and not disposed.
- Checked in headless Chrome (CDP, existing dev server on :5179): Epoch I start, Epoch II, close-ups, a forced mid-stride pose with spear. Not played by hand.

### Next steps
1. Playtest by hand: look at the walk cycle on the new bodies (arm swing may clip sleeves at the extremes).
2. Hands are mittens; add fingers if close-ups matter. Upper-arm/armpit weights are distance-based and stretch a bit.
3. Possible: wolf model, children/elders for the timelapse, per-epoch clothing variants (woven cloth for Epoch II+).

## 2026-12-10: Epoch III, saves, Pages

### Done
- **GitHub Pages was serving the raw source.** The live site loaded `/src/style.css` and `main.ts` straight from the repo
  (the Pages source is still "Deploy from a branch"), so the Vite build from `deploy.yml` never showed. The workflow itself
  builds and uploads `dist` fine. **Fix needed in repo settings:** Settings → Pages → Build and deployment → Source:
  **GitHub Actions**, then re-run "Deploy to GitHub Pages".
- **Epoch III — Marks in Clay** (c. 3,500 → 1,200 BCE) is playable. Same valley, now a town; 9 new people (`TRIBE3`)
  inherit up to 3 farmers, a baker, potter, builder, firekeeper and one hunter.
  - The hook: without records, 3 grain vanishes from the store every 45s (`THEFT_TIME`) and people accuse each other.
  - New: storehouse with steps (`M.makeStorehouse`) by the fire, the potter's kiln beside it (`M.makeFurnace`),
    copper ore outcrop north-west of the cave hill (`ORE_AREA`, `World.addOrePickups`). New items: stylus (C with 1 stick),
    clay tablet, copper ore, copper.
  - Core: press the first tablet at the storehouse → teach **keeping records** (Scribe, Trust 30) → the scribe counts the
    store (`recorded`, theft stops) → read the record aloud at the hearth (`readRecord`, the Epoch III "feast").
  - Optional: 2nd scribe, **smelting copper** (Smith, Trust 50; harvest yield 5 → 8), **making wheels** (Wheelwright, Trust 40;
    builds carts, farmers act every 8s), 12 records, storehouse 25, food 70.
  - Timelapse: roads (instanced tiles, revealed in order), the palisade comes down and a brick city wall with merlons goes up,
    a ziggurat (Ascendant) or house of tablets (Wanderer), forges, ~23 more fields, crowds. Its own summary.
  - New cave paintings: tablets, copper.
- **Saves / Continue**: reaching Epoch II or III saves (`SAVE_KEY`); the title shows "Continue: Epoch N". `Game.resume`
  fakes earlier epochs from the saved roles (`fakeEpoch1/2`, `runTimelapse`) and restores Divergence/Dependence/Progress.
  Dev shortcuts are now `?epoch=2` and `?epoch=3` (they don't overwrite a real save).
- Refactors: `newGeneration`, `beginEpoch`, `arrive` shared by the epoch setups; `gather` shared by feasts and the reading;
  `progressHist` replaces `progress1`.
- Tested in headless Chrome over CDP (SwiftShader): Epoch III start, theft, stylus, first tablet, teaching options, scribe count,
  reading, kiln, smith/wheelwright effects, paintings, time skip and summary on both paths; II → III through the button (save written);
  Continue from a saved Epoch III. Not played by hand.

### Next steps
1. Flip the Pages source to GitHub Actions (above).
2. Playtest Epoch III by hand: theft every 45s may be too harsh before you can reach Trust 30; check Smith/Wheel trust costs.
3. Ziggurat stair is a single tilted slab; give it real steps. Mud-brick houses from Epoch II are still entered as hide huts.
4. Epoch IV (iron / the first kingdom, c. 1,200 BCE): this is where the larger map and chunk streaming should start.
5. Main bundle is now > 500 kB; code-split the cutscene or lazy-load per-epoch content.
