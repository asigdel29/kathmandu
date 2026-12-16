# Asan Chowk: the Annapurna temple and the Ganesh temple

Tier B landmark on tile `x15_y17`. `paper.json` builds the two temples of the market square from the landmark kit. There is no model file.

## What the recipe builds

- **Annapurna temple**: a `pagoda` with 3 gilt roofs and brick walls, on one low step. It faces west. One pair of lion cards guards the door.
- **Ganesh temple**: a `pagoda` with 2 gilt roofs, 18 m north of the Annapurna temple. It faces south, into the square.
- **Site**: a printed `page` of paving between the two temples. The footprint in `hero.json` is that strip, 10 m by 25 m.

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Annapurna temple roofs | 3, all gilded | Nepali Times; Nepal Tourism Board |
| Annapurna temple axis | Faces west | Nepali Times |
| Annapurna temple guardians | Gilded lions at the door | Nepali Times |
| Ganesh temple storeys | 2, with a brass roof | The Longest Way Home guide |
| Ganesh temple place | North side of the square | Kathmandu Valley Tours guide; OpenStreetMap |
| Streets that meet in the square | 6 | Nepal Tourism Board |
| Position of the Annapurna temple | 27.7073663, 85.3122240 | OpenStreetMap node 3569849497 |

The guide gives two storeys for the Ganesh temple, not a roof count. The kit gives one roof to each storey, so the recipe builds two roofs.

The sources do not give the size of the temples. The recipe uses estimates from the reference photos and from the open ground on the map:

- Annapurna temple: 4 m square, 11.3 m high with the step and the finial, eaves 6.6 m across.
- Ganesh temple: 3 m square, 7.8 m high with the step and the finial.

## Tile

The backlog lists tile `x14_y17` and the anchor 27.7083, 85.3113. OpenStreetMap puts the Annapurna temple 90 m east of that point, in tile `x15_y17`. `hero.json` uses the OpenStreetMap position and tile `x15_y17`.

## Limits of the kit

- The real Annapurna temple stands against the houses on its east side. The recipe builds a free pagoda.
- The single-roof Narayan temple and the fish stone are not built. No map source gives their positions.
- The kit builds each roof as an eave skirt under a stepped lid. The roof height is 0.42 of the storey height. There is no sloped hip.

## Layout

The anchor is the Annapurna temple. The footprint holds no OpenStreetMap building, so the tile build removes only street props inside it.

## Check

```
bun run pipeline validate x15_y17
bun run pipeline validate --heroes asan-chowk
```
