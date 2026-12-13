# The human body

The people in Epoch are shaped from MakeHuman's base mesh. Everything here is data from the MakeHuman community, released
under CC0 1.0 (public domain, no credit required; given anyway):

- `body.npz`: base mesh, texture coordinates, joint positions, skin weights and the shapes named in `people.py`, from
  <https://github.com/makehumancommunity/makehuman> (`makehuman/data`, see its LICENSE.ASSETS.md). None of its code is used.
- `skin_traveler.jpg`: `young_caucasian_male`, from the MakeHuman system assets pack.
- `skin_tribe_f.jpg`: `middleage_caucasian_female`, from the same pack.
- `skin_tribe_m.jpg`: `onlytheghosts_old_eurasian_male` by OnlyTheGhosts, from the pack skins02.
  Packs: <https://static.makehumancommunity.org/assets/assetpacks/index.html>

Some other packs there are CC-BY. Check before adding one.

## Changing somebody

1. Edit their shapes in `people.py`.
2. If you named a new shape, run `pack.py` (needs a copy of `makehuman/data`).
3. Build: `blender -b --factory-startup -P art/build_people.py -- public/models [preview_dir] [names]`.

`skins.py` evens out a skin texture so that the game can lay any skin tone over it.
