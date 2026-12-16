# Dharahara (धरहरा)

Tier A landmark on tile `x15_y16`. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## From the references

- **Height**: 72 m (Wikipedia, BBC, Republica). The recipe builds 72.0 m from the plaza to the tip of the pinnacle. The project site gives 82 m with the pinnacle; the recipe uses the 72 m figure that three sources agree on.
- **Storeys**: 22 (BBC, Republica). The kit prints bands, not floors. The shaft shows eight rings.
- **Viewing balcony**: on the 20th floor, 2.5 m wide (project site, Republica). The recipe puts the balcony ring at 53.3 m, 2.0 m out from the shaft.
- **Form**: a round white tower "shaped like a minaret" (BBC), in the style of the old tower with a larger diameter (Republica). The shaft tapers from 12.1 m across at the foot to 8.5 m under the balcony.
- **Ground floor**: 256 m² (project site). The square base under the shaft is 16.8 m across. The OpenStreetMap outline of the tower is 15.3 m across.
- **Top**: a lantern 6.4 m across and 7.7 m high, a dome 3.2 m high, a short stepped spire and a gilt pinnacle. The old tower carried a 5.2 m bronze mast (Wikipedia).
- **Old base**: the base of the old tower survived 2015 and is kept beside the new one (Wikipedia, project site). OpenStreetMap maps it 30 m west of the new tower. The recipe builds a 7 m drum, 10 m across, on three steps. Its height is read from the photos, not surveyed.

## Parts

| Part | Size (m) |
|---|---|
| Plaza (the `terrace` site) | 57 by 29, rounded corners, lid 2.0 over the anchor |
| Square base | 16.8 across, two steps of 0.35 |
| Shaft, eight rings | radius 6.0 to 4.3, ring tops at 8.9, 15.3, 21.6, 28.2, 34.6, 41.0, 47.4 and 53.8 |
| Balcony ring | radius 6.2, at 53.3 |
| Lantern, dome, spire and pinnacle | radius 3.2, from 53.8 to 72.0 |
| Old base | drum radius 5.0, 7 high, on a 17 m square of three steps |
| Stair | 12 steps of 0.1667 by 0.9, 3.6 wide, up the east side of the plaza |

## How the kit builds a round tower

The kit has no tower piece. Each ring of the shaft is the drum of a `stupa` part with a flat dome. The rings stand on one axis and step in, so each ring hides the one inside it. The balcony and the lantern stand on tall hidden `plinth` levels of two inner parts. The eyes of the kit's harmika box are 0.7 m wide and sit under the spire.

## Frame

The anchor is the point in `world/heroes/heroes.json` (27.7006, 85.3120). The new tower stands at (16.7, 6.1) in the hero frame and the old base at (-12.9, -1.0), as the two OpenStreetMap nodes give them. `rotationDeg` is 0.

The ground under the plaza rises 3 m from north to south. The lid is 2.0 m over the anchor, so it clears the ground on every side. The south edge meets the ground level. The stair climbs the east side, where its foot is on the ground.

The footprint is the plaza outline. The tile build removes the two OpenStreetMap buildings inside it: the new tower and the destroyed old one.

## Check

```
bun run pipeline validate x15_y16
bun run pipeline validate --heroes dharahara
```
