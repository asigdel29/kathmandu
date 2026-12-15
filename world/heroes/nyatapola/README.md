# Nyatapola

Tier A landmark on tile `x29_y12`, built from the recipe `paper.json` (kit: `ensemble`, with no model file). Sources are in `hero.json` `references`.

## From the references

- **Five tiers**: five storeys, each under its own roof, the roofs stepping in toward a gilt finial (Wikipedia, bhaktapur.com). The recipe is a `pagoda` of 5 tiers, a 5.2 m square lowest storey, `taper` 0.84 (each plan a little smaller), `shrink` 0.92 (each storey a little lower), a 2.6 m overhang and a 3.5 m finial. Kraft tile roofs, brick walls.
- **Height**: about 30 m over the square, the figure that most sources give. The sources differ on the parts: the ISPRS survey measures a plinth of about 9 m and 33 m in all, and the Earthquake Spectra paper gives about 22 m for the temple above the plinth. The recipe builds 7.0 m of plinth (33 steps at the rise limit) and about 23 m above it.
- **Plinth**: five levels (ISPRS, Wikipedia). `podium`: 5 levels, 1.34 m each, 1.65 m wider per side than the one above, 21.7 m across at the foot (the OSM footprint way 170940682 is 21.7 m by 26.7 m, the extra 5 m being the stair).
- **Stair**: 33 steps (bhaktapur.com), a single flight up the middle of the south face (the temple faces Bhairabnath, which stands south of it in OSM). Each tread is 0.25 m deep and 0.2121 m high (7.0 m in all, under the 0.2125 m rise limit), so the stair line passes the front corner of every plinth level. 5.5 m wide.
- **Guardians**: five pairs of stone figures, one per plinth level (wrestlers, elephants, lions, griffins, Singhini and Baghini). The kit places ensemble pieces at ground height only, so one pair of lion cards stands at the stair foot and the pairs up the plinth are not built.
- **Top of the stair**: the kit gives the plinth levels no walk surface. The hero climbs all 33 steps, but one more step forward puts him down on the paving inside the plinth (kit limit).
- **Roof pitch**: the kit builds each roof as an eave skirt (0.5 of the roof height) under a stepped lid (0.74 of the eave plan); the roof is 0.42 of its storey's wall height, which gives the shallow, deep-eaved profile of the temple.

## Frame

The hero frame has its origin at the foot of the stair, so the stair stands on the terrain, and the temple is 12.5 m up the axis of the stair, `yawDeg` 20.07 clockwise from north (the long axis of the OSM footprint). `hero.json` `lat`/`lon` is that foot; the footprint is the OSM temple outline 1.2 m out, printed as paving.

## Check

```
bun run pipeline validate x29_y12
bun run pipeline validate --heroes nyatapola
```
