# Taudaha: the lake and its islet

Tier C landmark on tile `x11_y09`. `paper.json` builds the lake from the landmark kit as standing water (`site.water`). There is no model file and there are no ensemble parts. The lake is the landmark.

## What the recipe builds

- **Water**: one level sheet at 1285.9 m on the lake outline, with a shore band. The outline is the hero.json footprint, from the outer ring of OpenStreetMap relation 18077383.
- **Ground under the water**: the game cuts the terrain inside the outline to 0.5 m under the water. Next to a steep bank it is cut deeper, so the shore lands on the outline. No contour card stands on the lake or within 18.75 m of it.
- **Islet**: the round islet from OpenStreetMap way 342337212 (the inner ring of the relation), about 20 m across. It stands 0.6 m out of the water, with a stone rim and a planted top.

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Lake outline | about 277 m by 256 m, 41,000 m² | [OpenStreetMap relation 18077383](https://www.openstreetmap.org/relation/18077383) |
| Surface area | about 4 ha (0.04 km²) | [Poudel and Parajuli 2025](https://nepjol.info/index.php/jnha/article/view/85385); [Amarnepal, lakes of Nepal](https://amarnepal.com/lakes) |
| Islet | about 20 m across, round, with a rim and a tree | [OpenStreetMap way 342337212](https://www.openstreetmap.org/way/342337212); [Esri World Imagery](https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer) |
| Water level in the game | 1285.9 m | the terrain model: the lowest ground on the outline is 1285.93 m |
| Ground inside the lake in the terrain model | 1285.8 m to 1303.6 m (about 18 m of relief) | the tile's height grid |

## Water level

The sources do not agree on the level of the real lake:

- Poudel and Parajuli (Journal of Nepal Hydrogeological Association, 2025) give 1,350 m in the introduction and in the sampling method. The same article gives 1,291 m in its study area section.
- Amarnepal gives 1,325 m.

The recipe uses none of these. It uses 1285.9 m, from the game's terrain. All three figures are above the lowest ground on the outline in that terrain. Water at those levels would lie over part of the shore. At 1285.9 m the water meets the banks all around.

## Limits of the kit

- The islet has no tree card. The kit has none, so the planted top is printed.
- No shrine is built on the shore or on the islet.
- The hero wades in the lake. The water is not a walk surface, and the walk follows the cut ground under it.
- The islet's height (0.6 m) is an estimate from aerial imagery.

## Layout

The anchor (27.64833, 85.28249) is in the south-east part of the lake. A link to this landmark starts the hero 60 m south of the anchor, on the south bank, so the anchor is set from that start point. The point in `world/heroes/heroes.json` (27.649, 85.281) is about 165 m west-north-west of it, in the west part of the lake. That file is outside this landmark's paths. The footprint is the lake, so no tile building is removed.
