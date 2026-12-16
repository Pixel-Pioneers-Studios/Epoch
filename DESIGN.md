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

## The traveler's tech
The hide wrap used to be only a change of costume: the lighter and wrist link worked whatever you wore, and the coat
model wore a second pack while the real one lay on the ground. The rules now (*built*, except the pack's fate, the
visible glow under clothes, and era clothes):
- **The wrist link is fused to the traveler.** The 2879 team grafted it into the forearm, and it is the reason the
  traveler does not age. It can't come off, which gives "does not age" a cause instead of a hand-wave. Under the hide
  wrap or later clothes it is covered, but flaring it or teaching through it always shows the glow, so they always
  see it.
- **The lighter lives in the pack and has a charge: 5 lights, ever.** Changing into the hide wrap asks whether to
  tuck the lighter into the wrap or leave it in the pack. When the charge runs out it is dead metal, and it carries
  into later epochs only if any charge is left. Then the choice to show it costs something.
- **The coat stays in the pack** while you wear the hide wrap, and the traveler model wears no pack until you pick
  it up.
- **What happens to the pack:** at the end of Epoch I you hide it in the cave or leave it out. On the Ascendant's
  path it becomes a relic in the temple (later the ziggurat); on the Wanderer's path it stays buried. It can turn up
  again: scholars study the coat's fabric in Epoch 10; the AI lab gets hold of it in Epoch 15.
- **From Epoch II on, a Wanderer wears the clothes of the era** (taken from that epoch's villager wardrobe); the 2879
  coat becomes something you can choose to put on, to be seen.

## Danger
The traveler is immortal, not invulnerable. **Health** heals slowly when you stay out of trouble. Worship breeds
**Envy**; at 60, someone (a tribe member, later a priest's ally) broods for a while, then comes for you with a stone or a
blade. Fight back (click; the spear hits harder), run (they are slower than a sprint), or face them and talk them down
(E; easier with Trust, harder with Awe). Beaten or calmed, they back off and Envy drops. Dying ends the run: back to the
start of the epoch (Epoch I starts over from the gate).

### People who want what yours have
- **Raids** (Epochs I to III): every other day, late in the afternoon, a band comes for the fire and the meat, later for the grain. A
  warning comes first. Hunters pick up spears and stand with you; everyone else goes indoors. Each raid is bigger than the last.
- **Ambushes** on the road into each new land, and two **enemy camps** out in each land's wilds, worth salve, flint and food.
- Three kinds: *fighters* block ordinary blows and may swing twice, *brutes* do not flinch and must be dodged, *throwers* keep their distance.
  They attack a few at a time while the rest circle. A band that loses enough people runs.
- You: click, hold for a heavy blow, Space to spring aside, R to guard (with a spear or a shield), V to treat a wound with salve or food. Health
  comes back on its own only to 55 unless you are by a fire.
- **Difficulty** (Settings): Story, Survivor (default), Brutal.

## Might and the War General (from Epoch 4)
*Built in Epoch IV:* earning and losing Might, the offer of command at 50 on both paths, four orders in the fight, barracks
and a trophy in the timelapse. *Still planned:* vanishing after the war, and rivals who arm in reply.

A third earned stat next to Awe and Trust. Like the paths, nobody picks it.
- **Might** rises when you win fights (Envy attacks, raiders), fight in battles, teach weapons and drills by hand,
  and choose force in a crisis (sally out, strike first, break a riot). It falls when you talk fights down, spare a
  beaten enemy, or choose quarantine and talks over force. It carries into the next epoch 15% faded, like Awe.
- **At 50, in an epoch with a battle, you are offered command: the War General.** It combines with your path:
  - *Wanderer + Might:* a hired general under a borrowed name. You win their war, then vanish before the soldiers
    notice you never age; the stories become a legend of a nameless captain who turns up when the city needs one.
  - *Ascendant + Might:* a war god who leads the army in person. The strongest armies, but they rout when you fall
    or leave the field (Dependence).
- **The cost:** a high-Might city becomes a military power. The timelapse builds barracks, bigger walls and war
  monuments; rival powers arm in reply, so later battles start harder; winning battles that history says were lost
  pushes Divergence up. In 2879, Might decides how big an army humanity has, but an army alone does not win the
  finale.

## Battles (planned)
- **Personal combat grows with the era:** spear → bronze sword and shield (block) → iron → pike → musket (slow
  reload) → rifle → modern. Still 2.5D and click to attack; ranged eras add aiming.
- **Soldier is a role like any other** (later Officer): demonstrate a drill (shield wall, volley, cover and move),
  then coach it. Hand-trained soldiers hold their nerve longer; soldiers given drills through the wrist link fight
  perfectly but break when you are not nearby.
- **A battle is its own place** (a streamed battlefield, see *Large kingdoms*). Without command you fight in the
  line, and the outcome comes from how many soldiers were trained and how well. As General you also give squads
  orders (hold, advance, flank, fall back, form up) and chase the battle's objective (hold the gate until dawn,
  retake the breach).
- **Losing a battle does not end the run** (only your death does): the city takes losses, Progress drops, and the
  timelapse shows the scars.

## Core stats
- **Divergence:** how far history has drifted from what you remember. Higher divergence means your knowledge
  of the future becomes less reliable.
- **Progress:** how advanced humanity is. This feeds into how ready humanity is for the war in 2879.

## The journey
The people migrate, and each epoch happens in a land of its own (`src/place.ts`). Between epochs a map is drawn over the loading
(`src/journey.ts`), then you walk in by the road. The next land is built on the same page as a new `Game` (`main.ts`, `moveOn`), not by a reload:
the old game is disposed first (`Game.dispose`), and the renderer, models and sounds carry over. What crosses over: roles, trust or awe, Might, better edges, clothes, the lighter.

| Epoch | Land | What it looks like |
|---|---|---|
| I Spark | The Valley, the Jordan rift | pines, broadleaf woods, snow on the rim, a lake |
| II The First Harvest | The Golden Hills, upper Mesopotamia | dry grass, olives and oaks, wild grain |
| III Marks in Clay | Between the Rivers, Sumer | flat black mud, date palms, a river |
| IV The Sea Raiders | The Bright Coast, the Levant | pale rock, cypress and olive, the open sea |
| V (planned) | an Aegean city | the plague city of 430 BCE |
| VI (planned) | Alexandria, then Rome | the burning library |
| later (planned) | Tenochtitlan | the lake city of the Aztecs, on the way to the Black Death and after |

Each land has three **finds**, off the list of goals: the compass shows a question mark within 100 m. They give salve, a sharper
edge, food or trust.

## Epochs
1. **Spark** (c. 800,000 BCE): arrive through the gate, fire, the stone-tipped spear, hunting it yourself, teaching
   someone to hunt with it, cooking, then optional legacy goals (fire for everyone,
   more hunters, hide-working and cloaks, food stores). Tribe food drains over time; trained hunters hunt on their own. *Built.*
2. **The First Harvest** (c. 10,000 BCE): a village in the hills to the north, grown from what the timelapse built. A new generation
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

### The plan from here (epochs 4–17, planned)
Each epoch lands on a real turning point, nearly always a disaster the traveler remembers and can soften (a
plague, a famine, a fire, a collapse, a war), plus one big idea to teach. Rules for all of them:
- **The city is fictional; the history around it is real.** The valley city grows through every epoch and is hit by
  real events (the Bronze Age collapse, the Black Death, the world wars), but no real person is a character. Rival
  powers, empires and nations are unnamed or invented. That keeps Divergence honest: it is *this* city's history
  that drifts.
- **Every timelapse ends in the next epoch's year**, and builds only what was taught (same rule as Epochs I–III).
- **⚔ marks an epoch with a battle** (see *Battles*). Epochs without one still have Envy, mobs and riots.
- *Stretch* epochs can be cut without breaking the story; their timelapse just runs longer.

4. **The Sea Raiders** (c. 1177 BCE) ⚔. *The Bronze Age collapse.* Years of drought, an earthquake that cracks the
   wall, and the tin trade has stopped, so no more bronze. Ships of raiders are burning the coast; across the sea,
   whole palace kingdoms fall and forget how to write (as Mycenaean Greece really did). Core: find bog iron and
   teach the bloomery (Ironsmith: iron needs no tin), drill the town's first real defenders (Soldier: shield wall),
   hold the walls through a night raid, and save the archive (real twist: fire bakes clay tablets hard, so burning
   the house of tablets *preserves* it). Optional: a deep well against the drought, grain reserve 40, 6 soldiers,
   take in refugees from the fallen kingdoms (more hands, more Envy), a simplified script of ~25 signs (the alphabet,
   early). Timelapse to 430 BCE: iron tools everywhere, a harbour, a council house, an alphabet if you taught it,
   and a rival city growing across the bay.
   *Built (12 Dec):* all of the above. As built: 2 drilled soldiers are required and a standing guard of 4 is the goal, the
   grain goal is 20, the script has 22 signs, and the timelapse ends the game at a summary until Epoch V exists.
5. **The Plague Inside the Walls** (430 BCE) ⚔. *The Plague of Athens.* The city leads a league in a long war with
   a rival land power. Their army burns the farms, so the whole countryside crowds inside the walls, and a plague
   arrives by ship. You cannot explain germs, so you teach habits: boil water, wash, burn bedding, keep the sick
   apart. Core: teach Physician, build a fever ward outside the crowded quarter, bring clean water (cistern, then
   aqueduct), and win the assembly's vote (Envy talk-down scaled up to a crowd). The war choice: hold the walls
   (fewer deaths in battle, worse plague) or sally out and break the siege (a battle; command it on the General's
   path). Optional: triremes, a school of geometry (Teacher), a lighthouse. Timelapse to 48 BCE: the city is
   absorbed into a great empire as a rich port, with an aqueduct and a library.
6. **The Burning Library** (48 BCE) ⚔. *The fire at Alexandria.* The empire's civil war reaches the harbour; ships
   are fired and the flames reach the warehouses of scrolls. Core: teach Copyist and the codex (bound pages, easier
   to copy and carry), send copies to other cities before the war comes (knowledge stored in many places can't
   burn all at once), and stop the fire with a bucket chain and firebreaks while two armies fight in the streets.
   Optional: concrete and the arch (Engineer), the steam toy turned into a real pump (huge Divergence), a geared
   sky-calculator. Timelapse to 536 CE: roads, the empire splits, the city becomes a walled port of its eastern half.
7. **The Dim Sun** (536–541 CE), *stretch*. *The volcanic winter of 536 and the Plague of Justinian.* Volcanic
   dust dims the sun for a year and a half and the harvest fails; then plague arrives with the rats on grain ships.
   Core: feed the city (stores, cold-hardy rye and oats), rat-proof granaries and cats, and hold every ship 40 days
   before unloading (inventing quarantine 800 years early). Hunger riots instead of a battle. Timelapse to 1346.
8. **The Black Death** (1346–1347) ⚔. The army besieging a far trading colony catapults plague corpses over its
   walls (Caffa, 1346); the fleeing ships carry it home. Core: quarantine the ships (if you did Epoch 7, the city
   already does it: a big payoff), a physician corps, burn rat nests, and stand between a mob and the outsiders it
   blames (real massacres happened; talk them down or fight). Fight: a plague ship's crew tries to force a landing
   past the harbour chain. Optional: crop rotation, windmills, a university. Timelapse to 1453: more people
   survive, so guilds, mills and an observatory or cathedral.
9. **Ink and Cannon** (1453) ⚔. *The fall of Constantinople and the printing press.* The great walled capital the
   city is allied with is besieged by an army with huge bronze cannon; walls that stood for a thousand years fall
   in weeks. Far north, someone is printing with movable type. Core: build the press and teach Printer (books
   become cheap and can't be lost), teach low, angled earth bastions (the star fort, 50 years early; Engineer),
   and hold the breach. Optional: make gunpowder yourself, lenses and the telescope. Timelapse to 1665: print
   shops everywhere, star-fort walls, ocean ships (narration: smallpox crossing the ocean), a scientific society.
10. **Plague and Fire** (1665–1666). *The Great Plague and the Great Fire of London.* The last great plague,
    then a fire that burns four fifths of the city in four days. Core: grind a lens and show people the tiny life in
    water (germ theory two centuries early: big Divergence), a fire brigade with hand pumps and firebreaks (blow up
    houses in its path, as they really did), rebuild in brick with wide streets. Optional: cowpox vaccination 130
    years early, a lab notebook (the scientific method, Natural Philosopher), clocks for longitude. Looters, not a
    battle. Timelapse to 1854: steam engines, rail, factory chimneys, gas lamps, slums.
11. **Smoke and Cholera** (1854). *The Broad Street outbreak.* An industrial city; cholera in the poor quarter;
    machine-breakers riot against the factories (the first people to fear machines). Core: map the deaths and find
    the pump (statistics), build sewers and a clean water supply, teach the telegraph. Riots instead of a battle:
    talk the machine-breakers down or break them up. Optional: steel, the electric motor, school for every child.
    Timelapse to 1914: electric light, railways, telephones, and the nations arming.
12. **No Man's Land** (1916–1918) ⚔. *The Great War and the 1918 influenza.* Trenches, wire, machine guns, gas;
    then a flu that kills more than the war. Core: on the General's path, break the deadlock without throwing men
    at the wire (combined arms, armour, small-squad tactics); otherwise run a field hospital and teach gas masks.
    Then the flu: masks, isolation wards, close the schools. Optional: penicillin ten years early, radio.
    Timelapse to 1943.
13. **The Thinking Machines** (1943–1945) ⚔. *World War II, the codebreakers, the bomb.* The city is bombed;
    codebreakers build the first electronic computer; a weapon that can end cities is almost ready. Core: air-raid
    shelters and defence, help build the computer (Programmer), and the game's big dilemma: you know these machines
    become the enemy. Teach computing fully (Progress), hold it back (Divergence, a weaker 2879), or build limits
    into it from the start (sets up Epoch 15). Can you stop the bomb being used? Battle: a beach landing or the
    city's defence. Timelapse to 1962: rockets, television, suburbs, computer rooms.
14. **The Brink** (1962). *The Cuban Missile Crisis* (and the false alarms like 1983's). Thirteen days from the end.
    Core: in the war room, keep frightened officers from firing (the Envy talk-down at the scale of nations: Trust
    helps; Awe works too, but "the world only stays calm when you are in the room" is Dependence), and push for a
    direct line between the two capitals. No battle: fighting here ends the game. Optional: satellites and the moon
    early. Timelapse to 2047: networks, phones, a warming climate, the coast creeping in (sea level rises on screen).
15. **The First Mind** (2047). Superstorms flood the city, and the first general AI is switched on in a lab across
    town: the enemy's ancestor. Core: sea walls or moving the city uphill, then the lab: teach the AI the way you
    taught everyone (demonstrate, then coach: a machine as your student), decide what it values, whether it runs the
    power grid, and whether to tell anyone you are from 2879. The biggest Divergence lever in the game. Optional:
    fusion, orbital launch. Timelapse to 2400 (or straight to 2879 if Epoch 16 is cut).
16. **The Falling Star** (c. 2400), *stretch*. A comet on a collision course; cities on the Moon and Mars; the AIs
    run the habitats. Core: deflect it, with the AIs' help or without (a trust choice that echoes into 2879),
    evacuate what can't be saved. Timelapse to 2879.
17. **The Gate** (2879) ⚔. *Finale.* The burning city from the intro is the valley: you have lived every year of it.
    The war is now, and somewhere across the city your younger self is about to step into the machine. The battle
    uses everything you taught: armies (Might), how well people fight without you (Dependence), whether your memory
    of the war still holds (Divergence), what they have to fight with (Progress), and which side the AI you raised
    in 2047 is on. The last choice: let your younger self go (close the loop) or stop them. Several endings, from
    humanity alone and losing, to humanity standing on its own, to a peace with the machines.

## Saves
- Reaching a new epoch saves to `localStorage['epoch.save']`: epoch, path, Divergence, Dependence, per-epoch
  Progress, and the roles the previous generation handed down. The title screen then offers **Continue**, which
  rebuilds the valley (fast-forwarding the earlier timelapses with those roles) and starts that epoch.
- The world itself (exact hut and field positions) is not saved; it is regrown from the roles, so it can differ a little.

## The world
- Every land has the same plan on the ground (camp in the middle, meadow, flint, water to the south-west), with its own hills, trees, water and
  colours. In the first one:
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
