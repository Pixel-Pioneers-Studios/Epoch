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
  coach each step (timing minigame). The Ascendant can also bestow a skill instantly in a vision, for more Dependence.
- Genre: 2.5D adventure. You walk around, gather, teach individuals, and send groups out on tasks such as hunts.
- Every chapter ends with a summary: Progress, Divergence, and a path stat.

## Paths (chosen at the start)
- **The Wanderer:** lives among humans. Teaching requires **Trust**. When people notice you never age, you leave
  and come back in the next epoch under a new identity. Low divergence.
- **The Ascendant:** plays god. You get instant reverence and miracles, but **Divergence** and **Dependence**
  rise faster, and humanity may never learn to stand without you.

## Core stats
- **Divergence:** how far history has drifted from what you remember. Higher divergence means your knowledge
  of the future becomes less reliable.
- **Progress:** how advanced humanity is. This feeds into how ready humanity is for the war in 2879.

## Epochs
1. **Spark** (c. 800,000 BCE): fire, spears, hunting, cooking, then optional legacy goals (fire for everyone,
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
