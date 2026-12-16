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
  `updateMatrixWorld` override, so `animateHuman` and deer code are unchanged. Held items mount on `hand.R` (since 2026-12-12 `hand.L`, the true right hand).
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
  builds and uploads `dist` fine, but the branch build ran on the same push and finished last, overwriting it.
  **Fixed:** Settings → Pages → Source is now **GitHub Actions**, so only `deploy.yml` publishes.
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
1. Playtest Epoch III by hand: theft every 45s may be too harsh before you can reach Trust 30; check Smith/Wheel trust costs.
2. Ziggurat stair is a single tilted slab; give it real steps. Mud-brick houses from Epoch II are still entered as hide huts.
3. Epoch IV (iron / the first kingdom, c. 1,200 BCE): this is where the larger map and chunk streaming should start.
4. Main bundle is now > 500 kB; code-split the cutscene or lazy-load per-epoch content.

## 2026-12-10 (evening): A bigger world, real hunting, earned paths, danger, a 3D intro

### Done
- **No more choosing a path.** The path screen is gone. Begin → intro (first time) → you are thrown out of a portal into
  the valley with your pack. The **Awe** stat decides the path as you play (≥ 50 Ascendant, < 30 back to Wanderer).
  Small choices move it: the pack lets you swap the 2879 coat for a hide wrap (two player rigs, swapped by `setDressed`),
  a first-contact choice per epoch (`firstContact`), flint (E) vs. plasma lighter (F) for the fire, and visions
  through the wrist link (now offered on both paths). Interactions can carry an `alt` action on F.
- **Danger.** Health, a red hurt vignette, and **Envy**: worship makes it grow; at 60 a rival broods (😠 label), then
  stalks you (`assail` task) with a telegraphed swing. Click to strike, sprint away, or E to talk them down. Death shows
  a "Fallen" screen; Try again reloads into the same epoch (`sessionStorage['epoch.retry']`).
- **Hunting for real.** Q crouch (deer notice you at 3.2 m instead of 7; 12 m when running; ×1.3 in the coat), click
  to throw along the crosshair (ballistic, aimed at where the crosshair ray meets a deer or the ground) or stab at close
  range. Kills leave a carcass to butcher (hold E: 2 meat, 1 hide, your spear back). Missed spears stick in the ground.
  The tribe hunts on its own with sticks when hungry (poor odds). The spear lesson is a real hunt (see DESIGN.md).
- **Jump** (Space), with a tucked-leg air pose; crouch and throw poses in `animateHuman(..., pose)`.
- **Bigger world**: ~188 m walkable radius (was 84), terrain 540 m square. Grassland + second herd east, lake south-west,
  forests, hills, mountains, standing stones, compass. Deer now belong to a herd (`home`, `range`).
- **3D intro** (`cutscene.ts`, now lazy-loaded): its own renderer + UnrealBloom. Burning city with drones and searchlights,
  the shield dome hit by a swarm and shattering, the time-gate lab with the real traveler model walking into the light,
  and a light tunnel with the year rolling back. It fades out onto the in-game portal arrival (`beginArrival`).
- **Perf note:** a single map-wide InstancedMesh for the wilds made every shadow pass (including the camp fire's
  6-face point-light shadow, which renders even when the fire is out) draw all of it: 1.9 M triangles. Merging per
  80 m tile brought it to ~0.95 M (the old, smaller world drew ~0.83 M).
- Tested in headless Chrome over CDP (SwiftShader): every intro shot, the portal arrival, jump, crouch, throwing and
  butchering, the full spear lesson (demo kill → student stalks → coaching → student's kill → Hunter), first contact,
  plasma lighter → Ascendant, rival → death → Try again, Epoch III kneel choice, II and III time skips, II → III save.
  Not played by hand.

### Next steps
1. Playtest by hand: throw feel (speed 30, gravity 6), notice ranges, rival damage (22/28) and Envy growth rates.
2. The camp fire's point light casts shadows even when unlit; turning it off when out would save a lot of work, but
   changes the light count (a shader recompile), so do it behind the next fade.
3. Rival in Epoch III should look like a priest's man; no new model yet.
4. Wolves at night would give the Wanderer some danger too.

## 2026-12-10 (night): An intro that shows a war, and Blender-built nature props

### Done
- **The intro is a war now, not an occupation.** Six shots (≈51 s): title → **street battle** → **jet run** → fortress →
  lab → jump. New module `cutscene-props.ts` holds the shared pieces; `cutscene.ts` keeps the reel, audio and stages.
  - **A real city** (`buildCity`): a street grid with low-rise shops and flats (lit shop fronts with glazing, awnings,
    roof tanks and plant rooms), mid-rise blocks, a downtown of setback towers with spires, houses with pitched roofs at
    the edges, parks, ruined blocks, abandoned and flipped cars, street lamps (some flickering or out), lane markings,
    and a snapped overpass across the avenue. Static geometry is merged into four meshes; window UVs are scaled per
    building so panes are the same size on every facade.
  - **Street battle**: soldiers (traveler model re-dressed: helmet, olive coat, rifle, aim/kneel pose) hold a barricade
    while machine infantry (procedural, backward-kneed, gun arm) advance and some fall; a siege walker sweeps the street
    with red light until two human jets come in low over the camera and bring it down with missiles. Civilians run back
    past the line. Rooftop AA guns and searchlights work the sky.
  - **Jet run**: chase camera down the avenue behind a human fighter and wingman, killing drones with cannon and
    missiles (shot-down drones tumble and crash), ground strikes ahead, AA flak, a machine swarm over downtown; the jet
    pulls up and the camera rises over the burning city.
  - **Fortress**: the city fights back: tower guns fire cyan bolts out through the shield and swarm machines burst;
    three defender jets circle with missiles, until the shield breaks.
  - **Lab**: a real bunker (walls, ribs, girders, cables into the gate, tactical displays, red beacons, blast door),
    staffed by technicians at consoles (some turn to watch), guards at the door and gate, and a commander who follows
    the traveler. Two hits from the battle above shake the room, stutter the lights and shake down dust.
  - Sound: rifle bursts, machine zaps, jet flybys and missile hiss added to the WebAudio score.
  - `M.makeHuman` takes `coat`, `pants`, `glow`, `pack: false` and `helmet` to re-dress the traveler model.
  - Dev: `?intro` / `?intro=N` plays the intro from shot N; `window.__intro.paused` / `.seek(sec)` to inspect a moment.
- **Nature props are built in Blender** (`art/build_props.py`, same toolkit as the characters; it imports
  `build_models.py`, whose build loop is now behind `__main__`):
  `blender -b --factory-startup -P art/build_props.py -- public/models [preview_dir]` → `public/models/props.glb` (~450 KB).
  Pines (ragged drooping tiers), broadleaf trees (limbs + metaball crown), hull-and-noise boulders, metaball bushes, grass
  and reed clumps, stick piles, flint flakes and ore crystals, with AO and paint baked into vertex colours. Each has a
  `_hi` mesh (valley props via `makeTree`/`makeRock`/`makeBush`/`makeGrassTuft`/`makeStickPile`/flint and ore shards)
  and a `_lo` mesh (the wilds, still merged per 80 m tile, now indexed and smooth-shaded; instance tints multiply the
  baked colours). Rocks are painted neutral and tinted, so cave walls and fire rings keep their colours.
- Triangles in normal play: ~1.09 M (was ~0.95 M).
- Checked in headless Chrome over CDP (SwiftShader): frames from every intro shot, Epoch I start, the flint area, the
  meadow, and an aerial view of the wilds. `npm run build` passes. Not played by hand.

### Next steps
1. Watch the intro at full speed with sound: timing of lines vs. the jet pass and walker kill, gunfire mix level.
2. The machines, jets and soldiers' kit in the intro are still procedural; they could move to Blender like the props.
3. Huts, houses, granary, furnace, ziggurat etc. are still built from primitives in `models.ts`.

## 2026-12-10 (late): Buildings and the intro's machines built in Blender

### Done
- **`art/build_structures.py`** → `public/models/structures.glb` (~1.5 MB), same toolkit as the characters and props
  (bevels, subdivision, noise wear, booleans for doorways, AO and paint baked into vertex colours). Authored in three.js
  space (Y up, fronts toward +Z) and converted as it's built:
  `blender -b --factory-startup -P art/build_structures.py -- public/models [preview_dir]`.
  - Buildings, as whole meshes: `hut0-2`, `rack`, `stake0-1`, `quern`, `granary`, `house0-2`, `storehouse`, `furnace`,
    `cart0-1`, `pot`, `ziggurat`, `archive`. `makeHut`, `makeHouse`, `makeGranary` etc. in `models.ts` now place these
    instead of building from primitives. The heaviest is the ziggurat at ~12 K triangles.
  - Intro machines, exported part by part around their joints so `cutscene-props.ts`'s pivots still animate them:
    `robot_pelvis/torso/gun/arm/thigh/shin`, `walker_hull/thigh/shin`, `drone_body`; and whole: `jet`, `rifle`.
  - `models.ts` loads `props.glb` and `structures.glb` together (`loadProps`); every name the code asks for is in them.
- Checked in headless Chrome over CDP (SwiftShader): Epoch III from the ground and from the air, intro shots 1–3,
  no console errors. `npm run build` passes. Not played by hand.

### Measured (Epoch III, at the start position)
| | triangles / frame | draw calls |
|---|---|---|
| last commit (f39f8ee) | 3.95 M | 4,579 |
| now | 5.27 M | 3,171 |

Main pass alone is 1.76 M triangles in 1,649 calls (2,653 visible meshes, 1,147 casting shadows); the rest is shadows:
the sun plus the camp fire's point light, which renders all six cube faces. Epoch I is 1.06 M / 507.

### Next steps
1. Epoch III perf: merge static town geometry (buildings, fences, fields) per chunk like the wilds, and limit what the
   fire's point light shadows (or drop its shadow when unlit — see the earlier note).
2. Watch the intro at full speed with sound (still open from the previous entry).
3. Rival in Epoch III as a priest's man; wolves at night (still open).

## 2026-12-10 (later): Draw less per frame; coat and arms fixed

### Done
- **Camera far plane follows the fog** (`setFog` sets `camera.far = fog.far + 10`; was a fixed 700 m with fog opaque at 290 m).
- **Shadows**: the camp fire's point-light shadow (six extra renders) fades in at dusk through `shadow.intensity`
  (no shader recompile) and is only redrawn while it shows and the camera is within 60 m (twice a second beyond).
  Stick piles, flint/ore shards and clay lumps no longer cast shadows.
- **Static batching** (`src/statics.ts`): valley trees, rocks, bushes, cave, standing stones and every town building
  register with `world.statics`; each 32 m tile is merged into a few vertex-coloured meshes (material colour baked in).
  Originals stay in the scene for the game to move/hide/remove; the batcher moves merged ones to a layer no camera draws,
  watches transform + visibility, and rebuilds a tile (~2 ms) when something changes or has held still for 1 s
  (so growing buildings and huts swapped for houses just work). `world.statics.stats()` in the console.
- **Distance versions (LOD)**: tiles past 64 m draw their `_lo` version (props' existing `_lo`, plus new `_lo` buildings
  from `build_structures.py` `add_lo`, ~20–30% of the faces). Characters get `<part>_lo` skinned copies at ~20%
  (`build_models.py` `add_lods`, same armature) swapped in past 24 m by `M.updateLods` (game and intro loops); part
  toggles (beard, cloak, pack) go through `showPart` so both versions agree.
- **Sparks** are one pooled `InstancedMesh` (was a new mesh + material each: ~1,100 draw calls when the town grows in).
  They shrink as they die instead of fading.
- **Coat glued to the arms / skin flaps when walking** (all humans). Two causes, both in `build_models.py`:
  the body was one metaball field, so the hanging hands and forearms fused into the hips (a web of skin stretched
  whenever an arm swung), and distance-to-bone skinning gave the waist and hips part arm weight. Clothing copies body
  weights, so the coat's sides followed the arms. Now `build_body` builds core and arms as separate surfaces unioned
  at the shoulders, tags arm vertices (`armpart`), and `skin` keeps arm bones on the arms (blended only near the
  shoulder joint). `skin_from(arms=...)` keeps clothing off mostly-arm vertices except the coat's sleeves (vertex
  group `sleeve`), and `strip_on` lays belts/straps on the coat body, not over the sleeves.

### Measured (headless Chrome, SwiftShader; varies with time of day and where people stand)
| | before | after |
|---|---|---|
| Epoch I, triangles / draw calls | 1.06 M / 507 | 0.64–0.85 M / 212–263 |
| Epoch III, triangles / draw calls | 5.27 M / 3,171 | 2.2–2.8 M / ~1,030 |
| Epoch III main pass only | 1.76 M / 1,649 | 1.06 M / 541 |

Most of what is left in Epoch III is the sun's shadow pass (characters and near tiles at full detail).

### Next steps
1. Playtest by hand: arm swing and coat on the new bodies, LOD pop at 24 m (characters) and 64 m (tiles).
2. Shadow proxies: cast shadows from the `_lo` meshes (shadow-camera layers) to cut the sun's pass further.
3. Leaving an interior sets fog to 55–150 m, but a new game starts at 70–290 m; decide which is intended.

## 2026-12-10 (night): Animation pass

- **Walk** now swings each arm with the *opposite* leg (left arm forward with the right leg). Before this, each arm
  moved with the leg on its own side. The shoulders twist a little against the hips and the head stays facing forward.
- **Sprint** has its own cycle and is no longer a sped-up walk. The whole body leans forward from the ankles
  (about 17° with the trunk). The arms are compact and swing front to back: about 34° forward and 29° back, elbows
  bent 75–100°, hand from hip to chest. While a foot is on the ground it's **locked** (two-bone IK pins the ball of the
  foot while the hips pass over it), and the stride rate comes from the leg geometry, so the feet don't skate. The
  ankles are animated now too: flat while planted, rolling onto the toes at push-off, toes up in the swing.
  Measured at 9 m/s: 4.2 steps/s, airborne about half the time, the planted foot drifts 0.17 m/s.
- **Stamina**: sprinting drains it (about 6 s from full); it comes back after you stop, faster standing still.
  Jumping costs a little. Run it dry and you're **winded**: no sprinting until it's back to 35, and standing still you
  bend over with your hands on your knees, breathing hard. A thin bar under the crosshair shows while it's not full.
- **Work has its own motions** instead of one arm-flail. Kneel and strike flint (leaning in to blow on the tinder),
  drive the digging stick and press seed in, stoop and cut grain, crouch to pick things up, knap flint, butcher,
  scrape hides, grind on a quern, hold meat over the fire, press a stylus into a tablet, work bellows, hammer pegs,
  raise and wrap a shelter, coil pots, toss sticks onto the fire, pull a spear out of the ground, read to the crowd.
  Students practising a skill use the same motion as the teacher. Firekeepers, farmers and wood-gatherers use theirs.
  People at a feast eat.
- **Hunting and fighting**: a proper overhand javelin throw with a step into it; a two-handed lunging thrust for kills in
  reach; the spear and digging stick point the right way in the hand. The rival winds up and brings the blow down
  overhand. Anyone struck flinches.
- **NPCs run** when they're moving fast (hunters chasing, people fleeing, followers catching up), and so do the
  civilians fleeing in the intro.
- **Deer gallop** when they flee (legs reach and gather in pairs, the body rocks and floats). A deer that half-notices
  you stops grazing, lifts its head and turns to watch you.

## 2026-12-11: Ice ages, mammoths, grass

**Ice ages in Epoch I's time skip** (`climate.ts`, `snow.ts`)
- Humans have lived through the whole Pleistocene, which was a run of glacial/interglacial cycles, not one long
  freeze. Since ~800,000 years ago they've come on a ~100,000-year beat: a slow slide into the cold, then a fast
  melt. `glacial(year)` follows the deep-sea record's terminations (I–IX), with harsher peaks where the real ones were.
- The skip now runs 27 s on a keyframed year curve (`ICE_SKIP`): the early cycles fly by (about 2 s each), the
  last glacial gets about 6 s, and the final melt slows down. The year readout says "glacial" / "interglacial".
- Snow: one shared snow-line uniform patched into the terrain, the wilds and the merged statics (`snowy()`).
  Up-facing surfaces above the line go white, so hills, then the valley, then roofs and tree tops get covered.
  The lake ices over, the sky goes pale grey, and round flakes fall during the coldest stretches.
- **Woolly mammoths** (`M.makeMammoth`, procedural): in the last glacial (~64,000–14,000 BCE) a herd of 8 (two
  calves) walks around the far side of the village from the camera. If the tribe has a hunter, one is brought
  down (the stone-tipped spear pays off). They leave as the ice retreats. New narration lines explain both.
- Epochs II and III are Holocene, so they have no snow.

**Grass** (`grass.ts`)
- Clumps of 5 tapered blades, instanced per 24 m tile, only around where the camera looks (built as they come
  into reach, 2 a frame; dropped when they leave). Colour comes from the ground under each clump
  (`world.groundColor`, now shared with the terrain), so the meadow is golden and dirt, rock, sand and the camp
  stay bare. Wind is a lean plus rolling gusts and flutter. Far clumps thin out and sink away before the fog,
  and snow buries them.
- Nothing grows under colliders, fields or roads, the cave mouth or pickups. `world.block` and the new
  `world.addSoft` rebuild the tiles they touch. The settlement wears the grass down near the camp in later epochs.
- Checked in headless Chrome (SwiftShader): Epoch I start, the skip at several years (warm, mid-glacial, the
  glacial maximum with mammoths, the final melt), and close-ups of the herd. Not played by hand; Epoch II/III
  grass not looked at.

## 2026-12-11 (night): The playtester; wolves, sabre-tooth and mammoths built in Blender

**Playtester** (`src/playtest.ts`, `tools/playtest/`, `.claude/agents/playtester.md`)
- `npm run playtest` plays the real game in headless Chrome and writes `playtest-out/latest/report.md` with pictures.
  No new dependencies: Vite serves the game, Chrome is driven over the DevTools protocol with Node's WebSocket.
- With `?playtest` (dev only) the page hands its clock to the playtester (`game.manual`, `game.frame(dt, draw)`):
  the game is stepped at a fixed 60 fps as fast as the machine allows (the whole suite takes ~15 s). `performance.now`
  and `setTimeout` follow game time too, so idle motion, fades and delayed toasts behave as in play.
- A **watcher** checks every frame without being told what to look for: NaN, things sunk into or floating off the
  ground, visible teleports, bones snapping (a sudden turn against steady motion, measured at 60 fps so quick eases
  don't count), a stuck player, errors. Each finding says what the character was doing.
- Scenarios (`tools/playtest/scenarios/*.mjs`): boot, first contact in the coat and in hides, nightfall without fire,
  lighting the first fire, a wolf attack, an animal gallery (every model through its gaits), Epoch II and III, and a
  bot that plays Epoch I on its own for 4 minutes. Filmstrips (a grid of frames of one subject) are for judging motion.
- The `playtester` agent runs it, looks at every picture, writes scenarios for new features, and reports what a
  player would notice. Use it after every feature.

**Found by it and fixed**
- The sabre-tooth showed for one frame where it last was (at camp, the first time) when it arrived: `catArrives`
  set it visible but the frame's position copy was skipped.
- At midnight the day counter turns over while it is still dark, so the wolf pack "arrived" a second time: every
  wolf teleported back to the hills in view, and wolves you had killed came back. The pre-dawn hours now count as
  the night before.
- Deer legs snapped between standing and mid-stride when they set off or pulled up (now eased).
- The sprint's planted leg (solved) and swing (keyed) didn't meet at toe-off: the knee stalled a frame, then
  snapped ~30°. Now handed over across 7% of the stride. The push-off is still sharp (the solve reaches full
  extension just before toe-off) and the watcher still flags it at the foot and shin; softening it means retuning
  the fitted cycle.

**Wolves, the sabre-tooth and mammoths are Blender models now** (`art/build_models.py`: `build_predator`,
`build_mammoth`; `public/models/{wolf,sabrecat,mammoth}.glb`, ~0.5 MB each)
- Same pipeline as the deer: metaball sculpts, painted markings (saddle, pale belly and muzzle, the cat's faint
  spots), baked AO, distance-weighted skins, `_lo` versions for distance. Jaws are separate pieces so they open
  without tearing; eyes are unlit (`peye`) so they shine at night; the cat's fangs and the mammoth's tusks hang
  from the head. The mammoth's long hair is sculpted into the body (a separate shell read as a hole in the flank).
- Joints sit where the procedural rigs pivoted, so `animatePredator` / `animateMammoth` drive them unchanged. Tails
  are modelled hanging at the game's rest angle (`TAIL_REST`, kept in step with `models.ts`). Calves hide `tusks`.
- `blender -b --factory-startup -P art/build_models.py -- public/models [preview_dir] wolf,sabrecat,mammoth`.
  An empty preview argument (`""`) now means no previews (it used to write them into the current folder).

## 2026-12-12: Epoch IV, first slice (The Sea Raiders)

### Done
- **Arrival, c. 1177 BCE:** an earthquake has opened the city wall on the lake side, the ground has gone to straw, fields
  yield less, and there is no tin. The wall is solid now; people path through the gate or the breach.
- **Iron:** dig bog ore by the lake, build a bloomery, smelt a bloom, teach an Ironsmith, get a sword beaten from it.
  Spare blooms become iron spearheads for the guard.
- **Soldiers:** the shield-wall lesson. How cleanly they were drilled, iron spearheads, and you standing near them all
  decide how long their nerve lasts.
- **The raid:** three ships, ten raiders or more. They land, run for the gap, fight the line, slip past it, loot the storehouse and flee
  the way they came. Townspeople run indoors. You strike with click and block with R or the right mouse button.
- Afterwards, calling the town to the hearth. Resting in the cave leads to a summary: the timelapse to 430 BCE is not built.
- Code in `src/epoch4.ts` (class `Siege`), models in `art/build_epoch4.py` -> `public/models/epoch4.glb`.
  Jump straight in with `?epoch=4`.
- Also fixed for every epoch: the gathering animation no longer swaps hands in one frame, and messages no longer cover
  the compass. Someone coming over to talk waits until you finish what you are holding E for.

### Measured (`13-raid-odds`: the line without the player, two runs of each)
- Two soldiers with a sloppy drill kill 2-4 raiders, then break: 16 grain lost. Two drilled through the wrist link break
  almost at once. Four drilled cleanly, with iron spearheads, kill 9-10 and lose nothing.
- It took repeated runs to see this: in three towns out of four, most soldiers were stuck behind a house and never reached the
  breach, and fleeing raiders could get stuck too. Both now follow a route map (`src/routes.ts`) made when the alarm goes
  up. The scenario checks that every soldier is at the breach when the raiders get there.
- Everyone else now goes along a house when they walk into one instead of pushing at it (`detours` in `game.ts`, all epochs).

### Next steps
1. Play the raid by hand: difficulty has only been tuned with a scripted player.
2. ~~The rest of Epoch IV~~ Done the same day, see below.

### Handedness
- Everyone was left-handed: characters face +Z, so the models' `.R` bones (+X) are their left side. `makeHuman` now maps
  the rig's L/R to the character's own left and right, arms and legs together. The models' bone names are unchanged.
- Pose signs stayed as they were: most were already written for a true right-hander (torso twists, guard "across",
  shield yaw), so the swap corrected them. Only `fear` and `orate` had to change.
- The traveler's wrist device moved to the left wrist (`art/build_models.py`), and thrown spears leave from the right.
- `14-handedness` checks all of this and films a spear throw.

## 2026-12-12 (evening): The rest of Epoch IV, and birds

### Epoch IV (`src/city4.ts`, class `City4`, owned by `Siege`)
- **The house of tablets:** one raider carries a torch and runs past the fighting to set it alight. Stop him, put the fire
  out, or let it burn and rake the tablets out of the ash, baked hard. If it never burns, you can bake them yourself.
- **Refugees:** after the raid, people from a fallen city walk up to the breach and sit down. Two of them, Kerowo and Aleka,
  get up and speak to you. Let them in (two more townspeople, more Envy), feed them and send them on, or turn them away.
- **The well:** dig, dig deeper, line the shaft. Neighbours come to help, then to draw water, and the harvest recovers (2 -> 5).
- **The script:** teach a scribe 22 signs, one for each sound. They pass it on by themselves.
- **Might:** rises with fighting, drilling and forging, falls when you talk people down. At 50, before the raid, the guard
  asks you to lead it. If you accept, keys 1-4 in the fight are hold, advance, fall back and form on me.
- **1177 to 430 BCE:** a harbour with traders, a council house, barracks and a trophy, and a rival city across the bay, built from
  what you taught. Ends at a summary until Epoch V exists.

### Birds (`src/birds.ts`, models in `art/build_birds.py`)
- Sparrows, crows, gulls, herons, and now and then a wedge of cranes. They feed, perch, wheel over the lake and roost at
  night. They fly up when you come close (closer if you crouch) and when a predator or someone running does. Crows find carcasses.
- In the first sowing lesson, a bad row brings them down on the seed.
- Each species is two instanced meshes, so all the birds together cost eight draw calls.

### Bugs the playtester found
- On "advance", soldiers kept walking back to the breach they were already standing in.
- The guard's offer of command was lost for good if the soldier was far away when it came up. It now waits and tries again.
- A student whose practice spot ended up inside the well froze the lesson. Lessons now start after 4 s regardless.
- Wild trees grew through the rival city, and the end summary was cut off at the top on short windows.

### Checked
- `16-archive`, `17-city`, `18-years4`, `15-birds`, and `19-reload`: a raid nobody stops, where the torch-bearer has to find the
  house himself, then a real save, page reload and load.
- The raid odds are unchanged by the torch-bearer: two hand-drilled soldiers kill 4-5 then break; four with iron kill 9-10 and lose
  nothing.

### Saves keep the town's layout
- `Game.layout` lists everything built, in order: what, where and in which epoch. It is saved with the start-of-epoch checkpoint
  and in full saves (`SaveData.layout`). Loading puts the same things back in the same order instead of faking the earlier
  timelapses. The order matters because walls and roads go round whatever was already there.
- What an epoch's setup places (storehouse, kiln, breach, bloomery, house of tablets, well) is looked up with `Game.recall`.
- Anything new that gets built must call `Game.log`, and needs a case in `Game.putBack`, or it will be missing after a load.
- A building's look and turn come from its position (`rngAt`), so it also comes back looking the same.
- Going back to the start of an epoch after a death now keeps the town too.
- `19-reload` compares positions across real page reloads, for the faked Epoch IV town and for one grown through all three live
  timelapses, plus a second load, a death and an old save.

### Known problems
- Saves made before layouts were recorded (below) still lay the town out afresh the first time they load. It stays put from the
  next save on.
- ~~Lining the well snaps the traveler's arms once~~ Fixed the same night, see "Combat, and a cheaper city".

### Next steps
1. Play Epoch IV by hand: the raid, the fire, and giving orders. All tuning so far is with a scripted player.
2. Epoch V, The Plague Inside the Walls.

## 2026-12-12 (night): Sound, and a loading screen

### Sound (`src/synth.ts` makes it, `src/sound.ts` plays it)
- The game was silent after the intro. Now: footsteps by ground (grass, dirt, stone, snow, water), wind, crickets, birds, the lake,
  the fire, wolves howling and growling, the sabre-tooth, blows, tools, voices without words, your own breath and heartbeat.
- Music is mostly silence: a bone flute now and then over a low drone, and drums while something hunts you.
- Everything is synthesised in code, about 190 seconds of it in 0.6 s: no audio files. Most sounds have several takes.
- `Game.updateSound` hands over what can be heard, and `Sound.update` works out feet, work, animals, weather and music by
  itself. Only one-off events call `sound.play`. New NPC actions need a line in `WORK` (beat matched to `chop` in `models.ts`).
- Inside, the outdoors is muffled, and the cave echoes. Settings has Volume, Sounds and Music.
- Written for Epoch I. Later epochs get the shared sounds and the raid gets the drums, but sword blows, ships, kilns and
  crowds have none of their own yet.

### Loading (`src/loading.ts`)
- Models, sounds, the valley, shaders and (first time) the intro's code are all ready before the title appears.
- Models are kept in the browser's Cache storage under a fingerprint of their contents (`vite.config.ts`), so a second visit
  downloads none. A rebuilt model is fetched again and the old copy deleted. Off in dev, where models change under the server.
- A failed download says so and offers to try again.

### Checked
- `20-sound`: steps against the legs, flint then fire then gasps, growl then snarl then bite, drums starting and stopping,
  and every recording for clipping, silence and bad loops. `playtest.heard` lists what would have been played.
- The production build in real time: levels at the speakers, storage, a blocked download. This caught the cave echo's sample
  rate stopping every loop from starting, which the stepped tests cannot see.

### Next steps
1. Listen to it. Levels and shapes were measured, but nobody has heard it yet: the voices are the likeliest to sound wrong.
2. Light and surfaces (sky, textures, night, water).


## 2026-12-12 (late night): Light and surfaces

### How it looks now, and where it is done
- `src/air.ts`: where the sun or moon is, the haze, the mist. `updateLighting` sets it once a frame from three palettes (day,
  golden hour, night) and the sky, the lake and every surface read it, so far hills fade into exactly the sky behind them.
- `src/sky.ts`: sun, drifting clouds, moon, stars. Worked out per pixel.
- `src/textures.ts`: eight tiling patterns (turf, soil, rock, bark, leaf, fur, cloth, skin) drawn in code in about 0.3 s behind
  the loading screen. They hold relief and light/dark, no colour: the models' painted colours stay.
- `src/surface.ts`: `surface(material, kind, moves)` turns a plain Lambert material into one of those. No model has texture
  coordinates; patterns are projected from three sides. **Every new material should go through it**, or it will look like plastic
  and fade to the wrong colour with distance. `scenery` (the default) guesses bark, leaf, stone or clay from the painted colour.
  It replaces `snowy`; snow still settles on the land, never on people.
- The ground is 8 x 8 smooth tiles that know what they are made of (`groundColor`'s `kind`), and a thick sward of short grass
  grows close to the camera.
- `src/water.ts`: the lake mirrors the sky, and within 70 m the hills, trees and people too. Clear at the edge; ices over.
- `src/post.ts`: the picture is drawn in full brightness range, then gets corner shading, contact shadows, glow, sun shafts,
  exposure and a light grade. Draw with `game.draw()`, never `renderer.render`, or it will not match.
- Fire is drawn in a shader on sheets that face you. Skins in the camp, cave and huts are modelled now (`hide0`, `hide1` in
  `art/build_props.py`); far trees got enough faces to keep their trunks.

### Speed (M4 Air, 2880x1800, real time)
- Epoch I: 60 fps at full sharpness, walking, at the lake and by the fire at night.
- `Post.pace` lowers the sharpness of the 3D picture (never below 60 %) if frames keep coming late, and raises it again later.
- **The Epoch IV city needs it**: it holds 60 fps at 60-70 % sharpness. It wants fewer draws before the next epoch adds more.
- The sun's shadows are redrawn every other frame. Settings has Effects (Low drops shading, glow, shafts and the mirror).

### Also fixed
- Wolves walked straight at you and pushed for ever against any rock or tree in between, and the pack waited for the one that was
  stuck. They go round now; `06-wolf-attack` starts them behind the cave and the trees.
- The hill over the cave came to a spike, flint floated above its stones, and bushes hung in the air on slopes.

### Checked
- `21-look`: every hour of the day, the lake, fire, skins, faces, nightfall, the ice age and the plainest settings, with limits on
  how dark night and how bright noon may be. Full suite: 22 scenarios, no failures.

### Known problems
- Tree crowns are still rounded shapes with leaves drawn on them, not branches.
- The faces and bodies are the weakest thing on screen now that the rest has improved.
- The intro has its own renderer and got none of this: its glows are still hard-edged balls.

### Next steps
1. Combat and camera: dodge, a heavy blow, impacts, trees that fade out of the way.
2. Draw the Epoch IV city with less work.


## 2026-12-12 (later that night): Combat, and a cheaper city

### Fighting (`src/fight.ts` has the numbers)
- **Click** is a quick blow. **Hold** it and the arm stays back; after half a second a heavy blow goes through. It costs breath, no
  shield stops it, and it leaves a raider reeling. Let go early, or be out of breath, and it is an ordinary blow. Works with the sword,
  the spear and bare hands.
- **Space** in a fight springs you the way you are walking, or straight back. For a third of a second nothing touches you. With nobody
  near it still jumps (`Game.inFight` decides, and the key hint changes with it).
- When something connects: the world nearly stops for a few frames, the camera kicks (a setting, Camera shake), drops or splinters fly the
  way the blow went, and whoever it was slides back instead of jumping there. Raiders and shields finally make a sound when struck.
- Blows land part way through the stroke, on whoever is in front of you *then*. They used to land the moment you clicked.
- Attackers must pass `from` to `Game.hurt`, or their blow cannot be dodged or blocked. It returns false if it never touched you.

### Camera
- Trees no longer push the camera in. Whatever is in the scenery between you and the camera (trunks, crowns, eaves, walls; not rock) is cut
  away in `surface.ts` around the line to you. Its shadow stays. Houses and rocks still push the camera in.

### Drawing the city
- **The people were the cost, not the buildings**: about nine meshes each, drawn again for shadows. `src/bodies.ts` welds what a person wears into
  one mesh. `showPart` marks it for welding again, so change clothes through that, never by setting `visible`.
- All grain stands in two instanced meshes, and field soil is batched. Put a field in place before anything grows on it.
- Shadows are cast by the light versions of people, houses and trees. One index holds both versions, and the part to draw is picked just before each draw.
- Same test, old code against new, 2880x1620 (M4): draws 1050-1700 -> 370-520, triangles 2.3-3.6 -> 1.6-2.1 million, processor time per frame
  4-5 -> 2 ms, whole frame 20-24 -> 18-20 ms. Epoch I is unchanged at about 14 ms.
- So the city **still lowers its sharpness** to hold 60 fps on a full 2880x1800 screen, mostly to 70-80 % where it was 70-80 % with more late frames.
  What is left is work per pixel (ground, post effects, surfaces), not the number of things.

### Also fixed
- Any hollow lower than the lake counted as water, and the breach is one: the raid was fought at wading speed, splashing, with no jumping. See `inLake`.
- Arms and legs no longer snap when one action follows another, or as a throw or thrust begins.
- Soldiers called out while still walking to shelter no longer appear at its door.

### Checked
- `22-combat` (blows, dodge, trees), `23-cost` (a budget for draws and triangles, and the people up close), and a duel with a wolf in `06-wolf-attack`.
- Raid odds still hold: every check in `13-raid-odds` passes.

### Known problems
- `16-archive` fails now and then, on how many people have reached the fire or whether the scribe speaks. The code from before tonight does it too.
- A raider struck in mid-run can still jerk a limb for one frame.

### Next steps
1. Play a wolf and a raid by hand. Hold time, dodge length and the kick were set by measurement and film, and nobody has felt them yet.
2. Faces and bodies: the weakest thing on screen.
3. Bring the intro up to the new look; it still has its own plain renderer.
4. Epoch V, The Plague Inside the Walls.


## 2026-12-12 (last thing): Conversations, a quiet screen, and a wolf pack worth fighting

From the second comparison with God of War (graphics 4.5, combat 5, characters 4, pull 4.5 out of 10): the two cheapest gaps first.

### Conversations (`src/talk.ts`)
- The camera moves in over your shoulder onto whoever is speaking, and back out after. It frames by height, so the face is always in the same
  place above the words. It cuts to the other shoulder if somebody stops in the way, and to both of you from the side when *you* do something.
- The words are a strip along the bottom. Everything else leaves the screen, and messages wait (`UI.talk`).
- `Game.stage` reads the text: they gesture for as long as the quoted words take, and kneel when it says so. `openT` is you, crouched with empty hands out.
- People who are not `npcs` (the refugees) set `Game.guest` to get the same camera.

### A quiet screen (`UI.focus`, `UI.setStats`)
- A bar shows for 5 s when it *jumps*, or while `pin` says it matters (health when hurt, food when low, the raid's). The mission shrinks to its current
  line. The clock, belongings and key hints go after a while. **Tab** shows all of it, as does Settings > Screen > Full.
- Messages: `big` ones take turns at the top, `now` (danger) goes straight there, all others are a feed on the left. Nothing covers the middle.

### Wolves
- 80 health: two quick thrusts or one heavy one. Two of the three must be killed or driven off before the pack breaks; after the first the rest draw back, howl and come again.
- They ring you outside your reach and take turns. The one whose turn it is crouches and snarls for 0.6 s (`WOLF_WIND`), then springs. An arrow points at it if
  it is behind you (raiders and rivals too). Miss, and it lands sprawling for a second.
- A wolf that can see your blow coming usually leaps back. It cannot while crouched to spring or sprawled: those are the openings.
- Blood is small dark drops, not red balls.

### Checked
- `24-talk`, `25-quiet`, `26-pack`. The last plays whole fights with five kinds of player. Standing still is death in about 19 s; everyone who fights back wins, the
  quick ones with about 90 health left and the slow ones with about 80. The scripted player never misses its aim, so real people will do worse.

### Known problems
- `16-archive` still fails about half the time, with the old code too: it depends on where people stand when the fire starts.
- A limb can still jerk for one frame (about 30 degrees) as a thrust begins while walking, and when a raider is struck.
- The close camera makes the faces matter more, and they have no mouth, eyelid or brow movement.

### Next steps
1. Play it by hand: whether 0.6 s is fair warning, and whether the quiet screen hides something you wanted.
2. Faces and bodies.
3. The first 15 minutes: danger early, and days that differ.


## 2026-12-13: Faces, the first days, and a new-looking intro

The rest of the list from the second comparison with God of War.

### People (`art/build_people.py`, `art/sdf.py`, `src/face.ts`)
- Rebuilt with signed distance fields: lids, lips, nostrils, separate fingers, hair grown in locks. The face moves (jaw, lids, eyes, brows, mouth corners),
  and hands close on what they hold. Far away they use hand-made light versions (`light_parts`), or a town goes over the triangle budget.
- `blender -b --factory-startup -P art/build_people.py -- public/models [preview_dir] [traveler,traveler_hide,tribe_m,tribe_f]`.
  The old people are gone from `build_models.py`, which is now animals and the shared tools.

### The first days (`src/days.ts`, `src/rain.ts`)
- Over the first ridge the black wolf has one of the tribe cornered. Save them and they take you home and tell the others; if you do nothing, two others come.
- Without a fire it comes back at night and drags somebody out of the cave. On the first night with one it stops at the edge of the light.
- Days differ: clear, mammoths, rain, mist with the wolf watching you, clear, then by chance. The hunt gives one message a day, and they vary.

### The intro (`src/cutscene.ts`, `src/cutscene-props.ts`)
- Drawn with the game's own `Post`. Fires are flames (`flame`), explosions ragged (`blastTex`), and glows fade out instead of ending in a disc.
- The street has a cold key light with shadows, and the lab a lamp; its walls were metal with nothing to reflect, so they were black.

### Also
- Trees near you are full models (`World.nearWilds`). While you talk, branches near the camera are cleared (`uYou.w` = 2).
- The spear is drawn back through the hand when something is at arm's length (`Game.shorten`), not left sticking through it.
- Arms have a top speed during a blow, and fingers always. People no longer stand inside each other.
- People called to something in the city go by the streets (`Siege.routeTo`, `Errand.route`). They used to walk straight at it and get caught behind houses,
  which is why `16-archive` failed half the time.

### Checked
- `27-faces`, `28-first-days`, `29-intro` are new. The "teleports" of Zimri, Tali and the wolves were the scenarios moving them.

### Known problems
- `19-reload` failed at the torch raider before this work and has passed since, but nothing was changed to fix it: it may come back.
- A raider's limb can still turn about 30 degrees in a frame when struck; at 30 fps a fast punch is reported too.
- `26-pack` is partly chance: once in six runs one scripted fight ended sooner than it should.
- The frame rate has only been budgeted (triangles and draws), not measured on a real screen. Nobody has listened to the rain or thunder.


## 2026-12-13 (later): A real human body

Agreed with the user: people start from a ready-made body instead of being sculpted by script. Everything else is still a scripted Blender build.

### People (`art/human.py`, `art/makehuman/`, `art/build_people.py`)
- MakeHuman's base mesh, shapes, weights and skins, all CC0 (sources in `art/makehuman/README.md`). Who they are is in `people.py`.
- `Human` shapes it and poses it onto our own skeleton (arms down, joints where `human_joints` says), so no animation changed. Jaw, lids and fingers use
  MakeHuman's weights; mouth corners, brows and nose are ours.
- Clothes are strokes round that body (`Human.region`). Hair, beard, brows and lashes grow from it.
- About as many triangles as before: the body has 18,600 (was 20,000), thinned only where clothes hide it.

### Skin (`src/surface.ts`, `src/bodies.ts`)
- Skin has a texture, inside each person's GLB, evened out round 0.5 so that any tone can be laid over it. `SKIN_MID` must match in both places.
- Less red light in the shade (`wrap`): it showed as patches on a real forehead.

### Also
- Brow movements are about half what they were; on a realistic face the old ones were a cartoon.
- Spear, stick and digging stick were 7 to 10 cm thick. They are now 3 to 5, and sit inside the fist.

### Known problems
- Hair is now the weakest part: locks like clay, with a hard edge along the forehead.
- Everybody made from one model has the same face, apart from nose, jaw and brow. More shapes in `people.py` would fix it, at about 2.5 MB per model.
- The four people files grew from 7.2 MB to 9.7 MB together.
- `15-birds` failed once in six runs (one bad first row) and `23-cost` once in six, before the bodies were thinned: both depend on chance.


## 2026-12-13 (later still): Trees with real branches

### Trees and bushes (`art/foliage.py`, `src/foliage.ts`, `leaves` in `src/surface.ts`)
- Twigs are modelled needle by needle and leaf by leaf, then rendered by Blender to one picture (brightness, which way each leaf faces, coverage).
  A tree is a wooden skeleton with bent cards of that picture on its twigs. The light version keeps the same skeleton and fewer, larger cards.
- Each plant is now two props, `pine0_hi` and `pine0_hi_leaf`. Use `plant` (in `models.ts` and `scatterWilds`) so that both are placed.
- The picture is stored as two opaque squares, because decoding clear pixels loses their colour. Smaller sizes are made in `setLeafPicture` and
  keep the same share of leaf, or trees go bald far away.
- Leaves move in the wind (`SWAY_GLSL`). Their shadows do not.
- Leaves within about 4 m of the camera clear away while you play, since it is often inside a crown now.
- Trees are taller: conifers 8 to 10 m and broadleaves 6 to 7 m before scaling (both were about 5 to 6). Trees against the city wall are cut back (`World.lop`).

### Cost (M4, 2880x1620, old code and new in turn)
- Nearly the same: deep in the forest 16.4 ms a frame where it was 15.6, the camp 12.8 (13.2), the wilds 11.2 (11.9). The city gate went from 2.63 to
  about 2 million triangles (it had gone over its budget of 2.6).
- What costs is leaves lying over each other, not shading or shadows: drawing their depth first, plainer light and cheaper shadows saved nothing.
  Fewer cards did. Leaves go to their light version at 28 m, everything else still at 44 (`LEAF_D`).
- `props.glb` grew from 1.8 to 3.4 MB; most of that is the picture.

### Checked
- `31-trees` is new: each kind near and far, the forest at four hours, and frame times on the real graphics card.

### Known problems
- `16-archive` failed once in eight runs (the scribe said nothing), then passed six in a row on the old code and the new: chance, as before.
- `04-nightfall` failed about one run in seven when the wolf had already taken somebody; the check now allows for it. `15-birds` still fails one in ten.
- Boughs can still reach into a house that stands close to a conifer.
- The change from light to full trees is still a switch, not a fade. Nobody has watched it in motion.

### Next steps
1. Hair and beards, with the same cut-out method.
2. The one-frame limb snap, then motion capture for fights (ask first: it is ready-made animation).


## 2026-12-13 (evening): Hair and beards made of strands

### Hair (`art/build_people.py`, `src/hair.ts`, `body` in `src/surface.ts`)
- Each lock is a narrow card that follows the head and then hangs. The game cuts strands out of it with a picture drawn in code (`hairMap`): four
  strips, for a full lock, a clumped one, loose hairs and a beard. A card's texture coordinates pick the strip.
- Only cards have those coordinates. Brows, lashes and the light version have none, and are drawn solid.
- Hair shines in two bands across the strand, and in the shade it mirrors a little sky. Without that, black hair in shade was a black hole.
- The solid fused hair is now only for far off and for shadows.
- Lashes run from lid to tip. They were rows of dots, one row per ring of the strip they are cut from.
- The relief on skin is finer and half as deep: up close it looked like cracked leather.

### Cost (M4, 2880x1620, old code and new in turn)
- The crowded city camp went from about 17.0 to 17.5 ms a frame. One head filling the screen costs up to about 2 ms more.
- The four people files grew from 10.0 to 13.0 MB together.

### Checked
- `32-hair` is new: a woman, a man and you from every side, in three lights, and either side of the change to the light version. Pictures only.
- The full suite passes, with two limb-snap warnings as before.

### Known problems
- Hair moves with the head and shoulders only. It does not swing or blow in the wind.
- Every man has the same hair and beard, and every woman the same hair. In the Epoch IV city that shows: near-identical men side by side in cave hides.
- The change to the light version is a switch, not a fade, and nobody has watched it in motion.

### Next steps
1. The one-frame limb snap, then motion capture for fights (ask first: it is ready-made animation).
2. More faces and haircuts, and clothes that fit the later epochs.


## 2026-12-13 (night): Bodies you can see, and an intro that is being lost

### Corpses (`animatePredator`, `layDeer`, `settle` in `src/models.ts`; `layOnSlope` in `src/game.ts`)
- A killed wolf, sabre-tooth or deer was still there, but 20 to 70 cm underground. The body turns about the ground between its paws, and was
  then lowered as if it turned about the hips. It is now raised by half its thickness, and lies along the slope.
- A dead predator's eyes no longer glow.
- Bodies last as long as before: until skinned or butchered, or until the timer runs out.

### The intro (`src/cutscene.ts`, `src/cutscene-props.ts`)
- Street: five of the seven soldiers are killed (three shot, two by a shell from a second walker), and the last two run. One of the two jets is
  shot down. Only two machine infantry fall, not four. The second line is now "Street by street, we are losing."
- Air: there are three jets, and all three are shot down, the one the camera follows last.
- Fortress: its three fighters are shot down before the shield breaks, and then the towers are hit.
- Times are in `ST`, `SKY_LOST` and `FORT_LOST`; the sounds read the same numbers.

### Checked
- `33-corpses` is new: it measures how each body lies. `29-intro` now counts the losses.
- Full suite: two checks fail now and then, and do so without these changes too: `20-sound` (growl, snarl, bite) and `19-reload`
  (fields after a death: the scenario expects four new fields, and sometimes only three fit).
- The limb-snap warning still shows up in some `09-autoplay` runs.

### Known problems
- The second walker is hard to make out in the dark at the end of the street.


## 2026-12-13 (late): The first block of 2879 built from a kit

Agreed with the user: try one block in the intro's street before doing the rest. The same parts are meant for walking round 2879 at the end.

### The kit (`art/build_city.py` -> `city.glb`, 0.85 MB)
- Parts, not buildings: a bay is 3 m wide, an upper floor 3.4 m, the ground floor 4.2 m. Brick, stone, concrete and glass walls, shop fronts, a lobby,
  a shutter, balconies, a fire escape, roof gear, and broken versions of the stone and concrete walls with three kinds of torn-open room behind.
- `src/citykit.ts` stacks them (`raise`) and comes out as one mesh per material. Walls get drawn brick, stone or concrete; the building's colour,
  street grime and soot are multiplied in.
- Windows are flat panes with a room worked out in the shader (walls, lamp, furniture, curtains, fire, smashed glass), so it shifts as you pass.

### The block (`makeBlock`)
- On the right of the barricade: brick flats, a glass block, a stone house, and a concrete one already half down.
- At `ST.facade` the stone house is hit: its front is swapped for the broken one, lumps fly into the street, and it burns. Before, the fire hung
  in the air over a side street.
- The old houses there are still rolled and thrown away, so the dice give the same city everywhere else.

### Cost
- 78,000 triangles, 27 meshes. Drawing the street at 1280x720 took 11 to 15 ms without it and 13 to 17 ms with it; runs differ by about as much.

### Checked
- `34-block` is new: the block from seven places, before and after the hit. The full suite passes.

### Known problems
- Next to it the plain box buildings look plainer than before.
- For walking up to: the shops have no insides but the painted ones, nothing is solid yet, and there are no light versions for far off.

### Next steps
1. If the user likes it: the left side of the street and the next block down, then the low and mid-rise blocks the jets pass.

## The black bands

- Cause: the soft-shadow pass (`src/post.ts`) is half the size of the depth it reads, so its samples fell exactly between depth pixels. Rounding
  flipped from row to row and flat ground shaded itself in evenly spaced dark stripes. It now reads the middle of a depth pixel every time.
- The straight black lines on bare rock were the rock pattern's cracks. Rock you walk on has its own pattern now (`slab`), without any; cliffs and
  boulders keep theirs.
- `35-bands` is new and fails on the old shader. Checked in Nimbus as well: five views, and all five sharpness steps.

## 2026-12-14: Lands, raids, and walking round things

From the user's playtest: too easy, people walk into walls, no real fights, no travel, nothing to explore, and why teach hides when they
already sleep on them. Also a favicon.

### Walking (`src/nav.ts`)
- Townspeople spent 65 to 82% of their walking time pushing at walls in Epochs II to IV. Now under 1% (`36-paths`). Everyone finds a way on a
  0.75 m grid; beasts have a wider one. The palisade is solid and has gates.

### Lands (`src/place.ts`, `src/journey.ts`, `src/finds.ts`)
- One land per epoch, with a migration and a map between. A land is chosen once per page load, so moving on reloads the page.
- Palm, cypress and olive trees, grass beds, carved pillars, a club and a copper axe are new Blender models.
- Old saves have no land in them and load in the valley.

### Fights (`src/foes.ts`)
- Raids, road ambushes, two camps per land, three kinds of enemy, three difficulties, guarding, salve.
- `39-odds` plays 72 fights of one against three. On Survivor: standing still always dies, in about 8 s; a careless player dies about 6 times in 8; a careful one
  nearly always lives, with 20 to 70 health left at the worst moment. On Brutal even the careful one loses alone: bring friends, or a camp at a time.

### Hides
- The first tribe sleeps on heaped dry grass. Furs appear once somebody can work a hide. The lesson says why: raw skins rot and go stiff.

### Page
- Favicon, home-screen icons, web manifest, description and link preview.

### Known problems
- Rome and the Aztecs are not in the game: they need Epochs V onward (DESIGN.md, The journey).

## 2026-12-16: A new land without reloading the page

First step toward walking from land to land through a crack in the mountain, with nothing going black. The next land used to be
built by reloading the page; now it is built on the same page, behind the map, as a new `Game`.

- `here` (src/place.ts) can change: `setPlace`, with `onPlace` for values worked out from it once (the lake, the bay, the ground
  colours, the wet-ground shader, which is now compiled per land).
- `Game.dispose` stops everything a game listens to, its loop and its timers (`later` replaces setTimeout in the game), takes the
  labels off the page, frees its geometry and the lake's mirror, and hands the renderer and post-processing to the next one.
  Materials and pictures are kept: most are shared, and freeing them would recompile every shader in the new land.
- `main.ts` `moveOn`: map up, old game disposed, `setPlace`, new game, the stored save resumed in it, walk in by the road.
  The menu and the playtester follow the new game (`Menu.use`, `Playtest.adopt`).
- `UI.wipe`: the last land's toasts, dialogues and body classes go. A fight left on `body` hid the HUD in the next land.

### Checked
- `40-journey` and `19-reload` go through all three moves on one page. Pictures: each land looks as before, HUD up.
- Full suite: 51 scenarios, 0 failed. `07-animals` crashed once in the full run (the page lost the playtester mid-gallery) and
  passed alone and after 01–06; not reproduced.

### Built a little each frame
- Measured: building a land took 0.8 to 1.6 s in one go, nearly all of it the ground (100 to 420 ms) and the wild trees and
  rocks (50 to 270 ms). Everything else in a new Game is a few milliseconds each.
- `World.steps()` builds the land in pieces (a ground tile, 300 tries at a tree, one merged tile of wilds). `main.ts` `slowly`
  runs about 6 ms of them a frame while the old game is still played under the map. `here` is the new land only while a
  slice runs and the old one in between, so each world only ever sees its own ground and water.
- Now: 0.2 to 0.35 s spread over frames, never more than 15 ms in one. Then the switch itself (the rest of the Game, its
  town and the save) is still one pause of 60 to 130 ms.
- Drought belonged to all worlds at once (a module variable that any new world reset to green). It is `World.parched` now.
- `40-journey` checks that each land built in pieces is the same as one built all at once (ground heights and colours, wilds,
  trees) and that no frame of the build is held up more than 25 ms.

### Known problems
- The switch to the new game is one 60 to 130 ms pause: next, the people, animals and town in pieces too, or the switch
  timed for a moment nobody can see (deep in the tunnel).
- On arrival, ~11 townspeople and the deer jump 4 to 120 m in one frame (watcher), as before this change.
