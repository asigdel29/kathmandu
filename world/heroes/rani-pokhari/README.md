# Rani Pokhari: the pond and its island temple

Tier B landmark on tile `x15_y17`. `paper.json` builds the temple on the island from the landmark kit. There is no model file. The pond itself is the water of the tile.

## What the recipe builds

- **Site**: a printed `page` of paving on the island and the causeway. The footprint in `hero.json` is that outline.
- **Island**: 18 m square, from the OpenStreetMap outline.
- **Causeway**: 72 m long and 3.7 m wide, from the west bank (Kantipath) to the island.
- **Temple**: a `shikhara` with 14 layers, on a podium of 3 steps, over one arcaded storey 5.5 m square. The tower is 9 m high and 4.7 m wide at its foot.
- **Pinnacle**: a gilt amalaka and kalasha.
- **Corner towers**: 4. They stand for the grouped pinnacles of the Granthakuta style.
- **Stair**: 6 steps on the west side, in line with the causeway. Rise 0.17 m, tread 0.6 m, width 2.4 m.
- **Guardians**: one pair of lion cards at the foot of the stair.
- **Axis**: the temple faces west, toward the causeway.

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Pond | 163 m by 126 m (water); 180 m by 140 m (site) | The Himalayan Times, 2020-09-20; Wikipedia |
| Pond outline in the tile | 166 m by 125 m | OpenStreetMap |
| Temple style | Granthakuta (shikhara), rebuilt 2020 | The Himalayan Times; The Kathmandu Post; Nepalese Culture journal |
| Material | Brick base, causeway and banks | Nepali Times, 2020-07-21 |
| Pinnacle | Gold-plated, 123 kg | The Himalayan Times, 2020-10-02 |
| Access | One causeway from the street | Wikipedia |
| Island and causeway plan | 18 m square; 72 m by 3.7 m | OpenStreetMap |

The sources do not give the height of the temple. The recipe builds 15.2 m to the tip of the pinnacle. This value is an estimate from the reference photos. The photos show a slender tower, about twice as high as it is wide, on a base block.

## Limits of the kit

- The kit prints the whole temple as pale ribbed stone. The real tower is white, but its base and its platform are brick.
- The stone elephant on the south bank is not built. The kit has no elephant.
- The four small temples at the corners of the pond are not built. They stand outside the footprint.
- The causeway is a flat printed strip on the ground. The kit has no bridge.

## Layout

The anchor is the middle of the island. The tile build removes the two OpenStreetMap buildings inside the footprint: the old temple block and the bridge.

## Check

```
bun run pipeline validate x15_y17
bun run pipeline validate --heroes rani-pokhari
```
