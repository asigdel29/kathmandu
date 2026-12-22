# Budhanilkantha: the sleeping Vishnu in his tank

Tier B landmark on tile `x21_y27`. `paper.json` builds the tank and the stone of the statue from the landmark kit. There is no model file.

## What the recipe builds

- **Site**: a printed `page` of paving inside the walls round the tank. The footprint in `hero.json` is the walled enclosure 1 m out.
- **Tank**: the page's water wash, 13.8 m along the statue and 15.1 m across, with corners of 2 m radius and a 1 m stepped stone edge. The `river` line runs round the tank and twice across it, so the wash fills the whole rectangle.
- **Statue**: a stone block of 3 low steps, 5 m long, 1.8 m wide and 0.64 m high, on the long axis of the statue in the middle of the tank.

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Statue | 5 m long, one block of black basalt, lying on the coils of the serpent Shesha, eleven hoods at the head | Wikipedia; Budhanilkantha Tourism Board; Sacred Sites; Lonely Planet |
| Tank | 13 m long, recessed, the statue in its middle | Budhanilkantha Tourism Board; Sacred Sites |
| Fence | Visitors see the statue through the fence round the tank | Lonely Planet |
| Statue outline and axis | 6.9 m by 3.9 m (with the hoods), long axis at 116 deg | OpenStreetMap way 686731982 |
| Tank outline | 14.4 m by 15.4 m, with a platform cut into the west side | OpenStreetMap way 1336906576 |
| Walls round the tank | About 19 m by 18.5 m | OpenStreetMap ways 1336906574, 1336906575 |
| Height of the statue over the water | About 0.6 to 0.8 m | Commons photo (2023) |

There is no tier, no roof and no plinth stair here: the temple is open air (Wikipedia). The statue block stands for the stone; its 3 steps (rise 0.2125 m, tread 0.6 m) give the 0.64 m that the photo shows over the water.

## Limits of the kit

- The kit has no reclining figure, no serpent hoods and no dark stone. The statue is a pale stone block of the right length, width, height and axis. A figure card for it is a kit change, outside this card.
- The four stone posts and the cloth canopy over the statue are not built. The kit column is 1 m wide, too thick for these posts.
- The tank is printed on the ground. The real water is about 1 m below the paving.
- The fence on the walls, the priests' platform on the west side and the shrines of the compound are not built.

## Layout

The anchor is the middle of the statue (OpenStreetMap way 686731982), 27.778174, 85.3623418. The point in `world/heroes/heroes.json` (27.7791, 85.3617) is about 120 m to the north-west, on houses. The tile does not change. That file is outside the paths of this card; it should move to the new point.

The footprint holds no OpenStreetMap building, so the tile build removes only the street props inside it. The page prints the hill to the east and the south as card layers every 8 m; their edges stand round the enclosure, so the tank court reads lower than the street, as the real tank is.

## Check

```
bun run pipeline validate x21_y27
bun run pipeline validate --heroes budhanilkantha
```
