# Vajrayogini, Sankhu (वज्रयोगिनी, साँखु)

Tier C landmark on tile `x34_y22`: the temple court of Vajrayogini (Gum Baha) on the wooded hill above Sankhu, with the three-roofed temple of Vajrayogini, the smaller two-roofed temple east of it and a long stone stair up to the court. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, the middle of the main temple; x points east, z points south. Heights are over the terrace lid unless the row says otherwise.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Temple court (the site) | `terrace` | 25.6 by 15.2, the court round both temples | lid 4.65 over the anchor's ground; walls 9 under it |
| Vajrayogini temple | `pagoda`, 3 tiers, gilt roofs, brick | 6.8 by 6.8 at the lowest storey | 12.5 to the top roof, 15.05 with the finial |
| Its plinth | the pagoda's `podium`, 2 levels | 10.8 by 10.8 at the foot | 0.6 |
| Two-roofed temple | `pagoda`, 2 tiers, gilt roofs, brick | 5.6 by 5.6, 12 m east and 3 m south of the main temple | 9.5 with the finial |
| Its plinth | the pagoda's `podium`, 1 level | 7.6 by 7.6 | 0.3 |
| Lions | `lion` pair, 1.2 m | either side of the main temple's south door | on the lid |
| South stair | two `plinth` flights in line, each 40 steps of 0.2 m, 0.25 m treads, 2.4 m wide, 0.6 m parapets | from the court's south edge down to the hill | 16.0 |
| North steps | `plinth`, `fit: "ground"`, 0.16 m steps | from the court's north edge to the ground north of it | see Frame and ground |

## From the references

- **Two temples**: in a cramped open area rise a larger temple with three gilt roofs and a smaller two-roofed temple (Locke, *Vajrayogini Temple of Samkhu*, Buddhist Himalaya 1988/89). The larger is the shrine of Vajrayogini, built in its present form by King Pratap Malla (Locke; Wikipedia: three storeys). The smaller one holds a caitya. The recipe builds a 3-tier and a 2-tier `pagoda`, both with gilt roofs.
- **Plan**: Carl Pruscha's map of the area (*Kathmandu Valley*, vol. 1, 1975, reproduced on kathmandu-valley-temples.com) shows the main temple as a square of about 6.6 m with its door and front steps on the south side, on a platform of about 11 by 9.6 m, and the smaller temple east of it and a little to the south, about 5.6 m square with a door in every side, on a platform of about 7.7 m. The map's two scale bars disagree by about 10 %, so these sizes are to about 10 %.
- **Roofs**: in the photos the lowest roof of the main temple is wide over the walls and the two upper roofs are smaller, all three of metal; the top of the smaller temple is gilt. The OpenStreetMap outline of the main temple (way 235411214, 13.4 by 12.6 m) is its lowest eaves.
- **Stair**: the hilltop is reached by a very long carved stone stairway (Wikipedia; Locke: the pilgrim climbs the flagstone steps from the foot of the hill).
- **Lions**: a pair of stone lions stands before the main temple's door (Wikimedia Commons photo).

## Roof pitch and steps

- **Main temple**: storeys of 3.6, 2.7 and 2.0 m (`shrink` 0.75), plans of 6.8, 4.2 and 2.6 m (`taper` 0.62), eaves 2.2 m out: roofs of 11.2, 8.6 and 7.0 m, inside the 13.4 by 12.6 m OpenStreetMap outline. A 2.5 m finial.
- **Two-roofed temple**: storeys of 3.0 and 2.1 m, plans of 5.6 and 3.4 m, eaves 1.8 m out: roofs of 9.2 and 7.0 m. A 1.8 m finial.
- **Steps**: the plinth levels are 0.3 m (0.24 m rise and the lid card), under the hero's 0.45 m step, so each plinth is its own stair. The south stair has two flights of 40 steps of 0.2 m.

## Frame and ground

- The anchor (27.7437454, 85.4670493) is the middle of the main temple's OpenStreetMap outline (way 235411214), in the temple compound (way 235411212). The point in `world/heroes/heroes.json` (27.7497, 85.47) is about 720 m north-north-east, on tile `x34_y23`; the temple is on tile `x34_y22`. That file is outside this card's paths.
- The hill falls to the south: the smooth ground falls 4.6 m across the main temple's plinth and 3.8 m across the smaller temple's. The page prints the hill as card layers every 8 m, and the court is on the edge between two layers: north of a line 1 m to 4 m north of the anchor the layer top is 4.6 m over the anchor's ground, south of it 3.4 m under it.
- So the court is a `terrace` (as the real court is a levelled terrace on the hillside): its lid is 4.65 m over the anchor's ground, 0.05 m over the upper layer, so the court is level with the ground north of it. On the south side its stone wall stands 8 m over the lower layer and reaches 9 m under the lid into it. The temples and the lions stand on the flat lid, so they need no per-part ground fit.
- The upper flight of the south stair stands at `baseY` -3.45 (`fit: "none"`, `at` its foot): its foot is 0.06 m in the lower layer (layer top 3.39 m under the anchor's ground), its top tread 0.1 m under the lid at the south edge.
- One flight holds 40 steps at most, so a second flight continues the stair to the hill, from `baseY` -11.45. Its foot is on the next layer and 0.7 m under the ground model, so the hero steps onto it where its treads come out of the ground.
- The north steps carry the hero from the ground model to the lid. The game walks the hero on the smooth ground model, which is about 2.4 m under the printed layer top at the court's north edge; without the steps the lid is a 2.4 m wall for him, though it looks level. The steps are fitted to the ground model (`fit: "ground"`, rise 0.16 m so the first riser stays under 0.45 m). They are inside the upper layer card, and only their top tread shows, 0.06 m over it, at the court's north edge.
- The hero walks up the south stair from the hill to the court, and down it.
- The footprint is the court round both temples. It stops at the rest houses round the courtyard to the north (ways 235411213 and 344813516) and the buildings south-east of it. The tile build removes the OpenStreetMap outline of the main temple (way 235411214), which the temple replaces. A vertical ray scan over the footprint and along the south stair (1 m and 0.5 m grids) hits no tile building.

## Estimates (no source gives them)

- The heights of the storeys and finials, the taper and the eave overhangs (from the photos).
- The place of the smaller temple (from Pruscha's map, set against the OpenStreetMap outline of the main temple).
- The court's outline, the plinth level heights, and the place and length of the south stair (the real stair comes up the hill from the south-west, longer than these two flights).

## Not built

- The lowest roof of the main temple is of metal and the two upper ones gilt; the kit gilds all roofs of a pagoda or none, so all are gilt.
- The rest houses round the courtyard north of the court stay tile buildings. The stupa halfway up the stair, the Bhairav stone and the Ganesh image, the caves, the water spout, the bell, the small caityas and the pine forest are not built.

## Check

```
bun run pipeline validate x34_y22
bun run pipeline validate --heroes bajrayogini
```
