# Kasthamandap: the timber pavilion of Maru Tole

Tier A landmark on tile `x14_y17`, at the south-west corner of Kathmandu Durbar Square. `paper.json` builds it from the landmark kit. There is no model file.

## What the recipe builds

- **Plinth**: one level. The `terrace` site is the footprint in `hero.json`, 18.7 m square, 0.85 m high.
- **Pavilion**: a `pagoda` with 3 tiers and dark timber walls. The lowest storey is 14.35 m square and 4.3 m high.
- **Roofs**: 3 kraft tile roofs. The lowest eave is 18.95 m across, so it covers the plinth edge.
- **Height**: 16.3 m above the plinth, with the 1.4 m finial.
- **Stairs**: one on each side. The east stair is the main one, 3.2 m wide, with a low parapet. The other three are 2.4 m wide.
- **Guardians**: one pair of lion cards at the head of the east stair.
- **Axis**: the pavilion is turned 11.5 degrees clockwise from north, as the OpenStreetMap outline is.

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Plinth plan | 18.7 m by 18.73 m | Coningham et al., Ancient Nepal 191-192 (Durham repository) |
| Height above the plinth | 16.3 m | The same paper; the ICNR 2021 structural paper |
| Storeys and roofs | 3 open halls, 3 roofs | The same two papers |
| Plinth levels | 1 | Coningham et al., after Banerjee 1980 |
| Main stair | East side, between a pair of lions | Coningham et al. |
| Entries | All four sides | Coningham et al. |

The sources do not give the plinth height. The 0.85 m value is an estimate from the reference photos (about five steps).

## Limits of the kit

- The kit prints closed timber walls. The real ground floor is an open hall with posts and low rails.
- The kit builds each roof as an eave skirt under a stepped lid. The roof height is 0.42 of the storey height. There is no sloped hip.
- Each stair is fitted to the ground. The step count follows the terrain: the rise is 0.17 m and the tread is 0.9 m.

## Layout

The anchor is the centroid of the OpenStreetMap outline of the pavilion. The footprint is that outline. The tile build removes the OpenStreetMap building under it.

## Check

```
bun run pipeline validate x14_y17
bun run pipeline validate --heroes kasthamandap
```
