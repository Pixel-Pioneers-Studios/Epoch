# Epoch

In 2879 humanity is losing a war against the machines. One traveler is sent back to the dawn of humanity, once and for
good, to get people ready in time. You do not age. You live through every year in between.

**[Play it in the browser](https://pixel-pioneers-studios.github.io/Epoch/)**

## The game

Each epoch is a turning point in history. You arrive among the people of that age, teach them something that changes
everything, and keep them alive through what comes for them. Then the years pass on screen, and the settlement grows
from only what you actually taught.

| Epoch | When | Where | What you bring |
|---|---|---|---|
| I · Spark | c. 800,000 BCE | The Valley | fire, the stone-tipped spear, the hunt, cooking |
| II · The First Harvest | c. 10,000 BCE | The Golden Hills | sowing, harvest, bread, pottery |
| III · Marks in Clay | c. 3,500 BCE | Between the Rivers | writing, copper, the wheel |
| IV · The Sea Raiders | c. 1177 BCE | The Bright Coast | iron, the shield wall, an alphabet |
| V · The Plague Inside the Walls | 430 BCE | The White City | a physician, a fever ward, clean water |

Many more are planned, through fire, war and the first thinking machine, back to the gate in 2879.

- **Teach by hand or by force.** Show someone how, then coach them through it. Or push a skill straight into their
  head through the link in your wrist, which is quick but leaves them in awe of you, envious, and dependent.
- **Nobody picks a path.** How you behave decides whether they see you as one of them (the Wanderer) or as a god
  (the Ascendant). Win enough fights and they may make you their War General.
- **You are immortal, not invulnerable.** Raiders come for the fire and the grain, and people who envy you come with
  a stone. Fight, run, or talk them down.
- **The animals work too.** Dogs bark at a wolf before you can see it, goats walk ahead of you when you herd them, and
  oxen pull the cart between the fields and the store.
- **History drifts.** The more you change, the less your memory of the future can be trusted.

## Controls

| Key | Action |
|---|---|
| W A S D, mouse | Move, look and aim |
| Shift | Sprint |
| Space | Jump; in a fight, spring aside |
| Q | Crouch |
| Click | Strike (hold for a heavy blow) |
| Right click | Hold to aim a spear or a flint, let go to throw |
| R | Guard; just as a blow lands, turn it aside |
| X | Change between spear and club |
| E | Interact |
| F | Use 2879 tech (they will see it) |
| C | Craft |
| V | Treat your wounds |
| H | Send a hunting party |
| 1 to 9 | Answer in a conversation |
| Tab | Show every bar, goal and thing you carry |
| Esc or P | Pause |
| T | Turn off the tutorial hints |
| F5 / F9 | Quicksave / quickload |

## Changes

What changed, newest first, is in [CHANGELOG.md](CHANGELOG.md), and in the game under **About** (title screen
or pause menu).

## Running it

Needs Node 22 or later.

```sh
npm install
npm run dev        # play locally with hot reload
npm run build      # type-check and build to dist/
npm run playtest   # play it headless and save screenshots to playtest-out/
```

Built with [three.js](https://threejs.org) and Vite. The models are built by Python scripts in [art/](art/) that run in
Blender; people are shaped from MakeHuman's CC0 base mesh (see [art/makehuman/README.md](art/makehuman/README.md)).
