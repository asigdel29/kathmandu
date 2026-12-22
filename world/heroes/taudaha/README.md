# Taudaha: the lake and its islet

Tier C landmark on tile `x11_y09`. `paper.json` builds the lake from the landmark kit as standing water (`site.water`). There is no model file and there are no ensemble parts. The lake is the landmark.

## What the recipe builds

- **Water**: one level sheet at 1285.9 m on the lake outline, with a shore band. The outline is the hero.json footprint, from the outer ring of OpenStreetMap relation 18077383.
- **Ground under the water**: the game cuts the terrain inside the outline to 0.5 m under the water. Next to a steep bank it is cut deeper, so the shore lands on the outline. No contour card stands on the lake or within 18.75 m of it.
- **Islet**: the round islet from OpenStreetMap way 342337212 (the inner ring of the relation), about 20 m across. It stands 0.6 m out of the water, with a stone rim and a planted top.

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Lake outline | about 276 m by 255 m, 40,900 m² | OpenStreetMap relation 18077383 |
| Islet | about 20 m across, round, stone-rimmed, with a tree | OpenStreetMap way 342337212; aerial imagery |
| Surface area | about 0.04 km² | amarnepal.com |
| Water level in the game | 1285.9 m | the terrain model: the lowest ground on the outline is 1285.93 m |
| Ground inside the lake in the terrain model | 1285.8 m to 1303.6 m (about 18 m of relief) | the tile's height grid |

The real lake surface stands higher, about 1,300 to 1,350 m by the sources. The game's terrain puts the whole basin about 1,286 m, and the water is set on that terrain so that it meets the banks.

## Limits of the kit

- The islet has no tree card. The kit has none, so the planted top is printed.
- The Naag shrine on the shore is not built. Its place is not mapped in OpenStreetMap, and the sources give no plan.
- The hero wades in the lake. The water is not a walk surface, and the walk follows the cut ground under it.
- The islet's height (0.6 m) is an estimate from aerial imagery.

## Layout

The anchor (27.64877, 85.28216) is the middle of the lake. The point in `world/heroes/heroes.json` (27.649, 85.281) is about 115 m west-north-west of it, in the west part of the lake. That file is outside this landmark's paths. The footprint is the lake, so no tile building is removed.
