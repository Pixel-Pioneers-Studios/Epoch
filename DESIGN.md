# Epoch: design notes

## Premise
In 2879, humanity is losing a war against AI. One person is sent back to the dawn of humanity to speed up its progress
and prevent disasters, so that humanity is ready when 2879 arrives. The traveler does not age until they reach 2879 again.

## Structure
- Each **epoch** is a playable chapter at a turning point in history.
- **Time travel is one-way and happens once.** The machine in 2879 is enormous and stays there; it sends the traveler
  back to c. 800,000 BCE and that's it. Between epochs the traveler *lives through* every year, shown as a time skip
  (years counting down, generations passing). The player chooses when to skip by resting in the cave, once the
  epoch's core goals are done.
- **The time skip is a timelapse of what you taught.** The settlement grows on screen while the years count down,
  built only from skills the tribe actually learned: shelters → a village of huts, hide-working → drying racks,
  widespread fire → more hearths, 2+ hunters (with shelters) → a palisade wall. Teach little and the camp stays bare.
  Later epochs follow the same rule at a larger scale (a village becoming a town, a town becoming a kingdom).
- **Teaching is demonstrate, then coach.** Pick a student, they follow and watch you do it first, then they try and you
  coach each step (timing minigame). Anyone can instead put a skill straight into their head through the wrist link
  (instant, but it builds Awe, Envy and Dependence).
- **Hunting is physical, and the tribe already hunts.** They have always chased deer with plain sharpened sticks and
  mostly fail (auto-hunts when hungry, ~30% success). What you bring is the stone-tipped spear and stalking: crouch (Q)
  to get close, click to throw (or stab at arm's length), then butcher the kill for meat and a hide. The spear lesson is
  a real hunt: your student must watch you make a kill, then they stalk a real deer (it keeps grazing) and you have to be
  there to coach them; their own throw brings it down. Hafted stone points are real history (c. 500,000 BCE), so
  teaching them at 800,000 BCE is a head start, not a plot hole.
- Genre: 2.5D adventure. You walk around, gather, teach individuals, and send groups out on tasks such as hunts.
- Every chapter ends with a summary: Progress, Divergence, and a path stat.

## Paths (never chosen; earned)
Nobody picks a path. You come through the time gate as yourself, with a pack, and what you do decides how they see you.
A hidden-ish **Awe** stat (shown on the HUD) tracks it: at **50** they start to worship you and you are on the
Ascendant's path; a god whose Awe falls below **30** becomes a person again (Wanderer).
- **The Wanderer:** lives among humans. Teaching requires **Trust**. When people notice you never age, you leave
  and come back in the next epoch under a new identity. Low divergence.
- **The Ascendant:** plays god. No Trust needed to teach, but **Divergence**, **Dependence** and **Envy** rise faster,
  and humanity may never learn to stand without you.

What moves Awe: your clothes (the 2879 coat draws stares and a little Awe over time; the hide wrap from your pack earns
extra Trust on first meetings), how you greet the first person you meet each epoch (empty hands vs. flaring the wrist
link; in later epochs, letting them kneel vs. lifting them up), lighting the first fire with flint (E) or the plasma
lighter (F), visions through the wrist link, and teaching by hand (which lowers it a little: they see you fumble).
Awe carries into the next epoch, 15% faded.

## Danger
The traveler is immortal, not invulnerable. **Health** heals slowly when you stay out of trouble. Worship breeds
**Envy**; at 60, someone (a tribe member, later a priest's ally) broods for a while, then comes for you with a stone or a
blade. Fight back (click; the spear hits harder), run (they are slower than a sprint), or face them and talk them down
(E; easier with Trust, harder with Awe). Beaten or calmed, they back off and Envy drops. Dying ends the run: back to the
start of the epoch (Epoch I starts over from the gate).

## Core stats
- **Divergence:** how far history has drifted from what you remember. Higher divergence means your knowledge
  of the future becomes less reliable.
- **Progress:** how advanced humanity is. This feeds into how ready humanity is for the war in 2879.

## Epochs
1. **Spark** (c. 800,000 BCE): arrive through the gate, fire, the stone-tipped spear, hunting it yourself, teaching
   someone to hunt with it, cooking, then optional legacy goals (fire for everyone,
   more hunters, hide-working and cloaks, food stores). Tribe food drains over time; trained hunters hunt on their own. *Built.*
2. **The First Harvest** (c. 10,000 BCE): same valley, now the village the timelapse built. A new generation
   inherits Epoch I's roles (firekeeper, up to 2 hunters, hide-worker, builder). Gather wild grain, craft a digging
   stick, sow the first field in the meadow, teach sowing (Farmer), harvest, bake flatbread, share it. Optional:
   2nd farmer, Baker (grain store → bread), Potter (pots raise grain cap), 6 fields, 20 stored grain, food 70.
   Hunters can be retrained as farmers. Timelapse to 3,500 BCE: fields spread with seasons cycling, huts become
   mud-brick houses (builder), granaries (potter/baker), ovens (baker). *Built.*
3. **Marks in Clay** (c. 3,500 BCE): the village is a mud-brick town with more grain than anyone can keep track of,
   and grain keeps vanishing from the new storehouse while everyone blames everyone. Cut a stylus, press the first
   tally into a clay tablet at the storehouse, teach record-keeping (Scribe), let the scribe count the store (theft
   stops), then read the record aloud to the town at the hearth. Optional: 2nd scribe, copper ore from the north-west
   hills smelted in the potter's kiln and taught (Smith: copper sickles, harvests 5 → 8), the wheel (Wheelwright:
   carts, farmers act every 8s instead of 14s), 12 records, storehouse 25, food 70. Timelapse to 1,200 BCE: roads
   (wheelwright), a brick city wall replaces the palisade (builder), a ziggurat to you (Ascendant) or a house of
   tablets (Wanderer) if there were scribes, forges (smith), far more fields and people. *Built.*
4. ... onward to 2879

## Saves
- Reaching a new epoch saves to `localStorage['epoch.save']`: epoch, path, Divergence, Dependence, per-epoch
  Progress, and the roles the previous generation handed down. The title screen then offers **Continue**, which
  rebuilds the valley (fast-forwarding the earlier timelapses with those roles) and starts that epoch.
- The world itself (exact hut and field positions) is not saved; it is regrown from the roles, so it can differ a little.

## The world
- The valley (camp, cave, meadow, flint rocks, clay bank, copper hills) sits inside a rim with two passes. Beyond it,
  out to ~188 m from camp: open **grassland** to the east with the big deer herd and a ring of standing stones, a
  **lake** in the south-west (you can wade at the edge; flint on the shore), patchy pine and broadleaf forests, rolling
  hills, then mountains all around. A compass at the top of the screen points to the main places.
- The wilds are baked into one merged mesh per 80 m tile (not one instanced mesh for the map), so the camera and every
  shadow map cull tiles they cannot see. Colliders live in an 8 m grid.

## Places and loading
- Buildings with interiors (cave, huts; later shops, forges, halls) are separate places. Entering one fades to black,
  detaches the whole outdoor world from the scene (nothing outside is drawn), builds the interior, warms shaders up,
  then fades back in. Leaving disposes every interior geometry/texture/material and reattaches the outdoor world.
- Interiors are cutaways (no front wall or ceiling) so the top-down camera can see in.
- Code: `src/interiors.ts` (builders, clamp, dispose), `Game.transition / enter / leave`.

## Large kingdoms (planned, later epochs)
- Fully explorable kingdoms are too big to keep loaded at once. Plan: split the outdoor world into chunks and
  stream them in and out around the player; anything enterable uses the interior system above.
- Epoch I's valley is small enough to stay loaded while outside, so it is only detached (not rebuilt) when going indoors.
