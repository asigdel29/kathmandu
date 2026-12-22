# Rudrayani, Khokana (रुद्रायणी, खोकना)

Tier C landmark on tile `x13_y07`: the three-roofed temple of the goddess Rudrayani in Chwe Lachhi, the main square of the brick village of Khokana. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, the middle of the temple; x points east, z points south. Heights are over the drawn ground under the temple (the card layer, see Frame and ground).

| Part | Kit | Plan | Height |
|---|---|---|---|
| Temple | `pagoda`, 3 tiers, kraft tile roofs, brick body, 2.3 m finial | 6.0 by 6.0 at the lowest storey, eaves 8.6 by 8.6 | 13.2 to the finial tip |
| Plinth | the pagoda's `podium`, 2 levels of 0.5 | 8.0 by 8.0 at the foot | 1.0 |

## From the references

- **Form**: a three-storey (three-roofed) pagoda in the Chwe Lachhi square, the dominant building of the village; the slanted struts carry fine wood carving (Wikipedia; Republica). It was built as a six-roofed temple; the top three roofs fell in the earthquake of 1934 (Republica). The recipe builds 3 tiers.
- **Height**: about 43 ft (13.1 m) from the base to the top (Saarang). The recipe builds 13.2 m from the plinth foot to the finial tip.
- **Square**: the temple stands with a pond (De Pukhu), a stone spout (Lachhi Hiti) and rest houses in the square, on the east-west street that is the axis of the village (Tokyo National Research Institute for Cultural Properties, 2016; Wikipedia).
- **Now**: the temple was badly damaged in 2015, taken down and is being rebuilt to the same scale by the village (Mori, 2026). The recipe builds the temple's form.

## Roof pitch and steps

- **Roofs**: the kit's eave skirt under a stepped lid. Storeys of 2.6, 2.29 and 2.01 m (`shrink` 0.88), plans of 6.0, 4.32 and 3.11 m (`taper` 0.72), eaves 1.3 m out (less on the upper tiers): roofs of 8.6, 6.6 and 5.2 m across.
- **Steps**: a plinth of 2 levels of 0.5 m. No source gives the plinth; it is an estimate.

## Frame and ground

- OpenStreetMap has the temple as a point (node 4344434602) and no outline. The anchor is that point. Aerial imagery (ESRI World Imagery, Bing) does not show the roof clearly in the dense village, so the place is the mapper's, to a few metres. The point in `world/heroes/heroes.json` (27.6358, 85.2981) is 2 m north of it.
- Khokana is on a rise, and the game draws it as card layers 8 m apart. Under the temple the drawn card top is 3.04 m under the smooth ground at the anchor (the smooth ground varies by 0.46 m under the plinth). A part fitted to the smooth ground would float 3 m over the card. The temple stands at `baseY` -3.02, 0.02 m over the card top, which is flat under the whole plinth. The site is `none`: a printed page follows the smooth ground and would float with it.
- The hero walks on the smooth ground (the known game limit on card-layer hills), 3 m over the drawn square, so he cannot step onto the plinth; he walks round the temple (see the PR).
- The footprint is the open square round the temple, from the temple to the building line on the east. No OpenStreetMap building has its middle on it; a vertical ray scan over it (1 m grid) hits the temple, the square's card, props, pigeons and the edge of one tile building at the south-west corner.

## Estimates (no source gives them)

- The plan (6.0 m at the lowest storey), the storey heights, the taper, the overhang, the finial and the plinth.
- The temple's place (see Frame and ground) and its turn (the plan is set square to north).

## Not built

- The projecting inclined lattice of the second storey, the carved struts and the deities on the ground storey (the kit prints the struts and windows).
- De Pukhu, the stone spout, the rest houses and the shrines of the square.

## Check

```
bun run pipeline validate x13_y07
bun run pipeline validate --heroes rudrayani
```
