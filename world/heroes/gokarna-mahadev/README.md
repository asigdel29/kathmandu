# Gokarna Mahadev (गोकर्ण महादेव)

Tier C landmark on tile `x24_y22`: the three-roofed Shiva temple of Gokarneshwor on the west bank of the Bagmati. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, the middle of the temple's OpenStreetMap outline; x points east, z points south.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Paving and river (the site) | `page` with a `river` line | the yard east of the temple to the Bagmati | on the ground |
| Gokarna Mahadev temple | `pagoda`, 3 tiers, kraft tile roofs, brick | 10.4 by 10.4 at the lowest storey | 15.7 to the top roof, 18.3 with the finial, over the podium foot |
| Podium | the pagoda's `podium`, 3 levels | 13.4 by 13.4 at the foot | 0.9 |

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Tiers | 3 roofs: the two lower roofs of tile, the top roof of metal, a pinnacle | Tribhuvan University thesis on Gokarneshwor; de.wikipedia |
| Front | The main door faces east, to the Bagmati | Tribhuvan University thesis |
| Plan and axis | Outline 16.3 m by 15.5 m (the lower eaves), sides at 9.6° and 99.5° | OpenStreetMap way 342842416 |
| River | The Bagmati, about 6 m wide, east and south-east of the temple | OpenStreetMap ways 751466758 and 343883920 |

- **Height**: the sources do not give it. The recipe uses an estimate from the photos, with a person as the scale: about 18 m to the tip of the finial. Lower wall about 10.4 m wide and 5.5 m to the eave; the tier widths are about 1 : 0.6 : 0.3.

## Roof pitch and steps

- **Roofs**: three tiers (`taper` 0.6, `shrink` 0.55): storeys of 5.6, 3.1 and 1.7 m, plans of 10.4, 6.2 and 3.7 m. The eaves stand 2.9 m out (`overhang`), so the lowest roof spans about 16.2 m, the size of the OpenStreetMap outline. A 2.6 m finial.
- **Steps**: the three podium levels (0.24 m rise and the lid card, 0.3 m each, 0.5 m wider per side than the one above) are the steps; there is no separate stair. Each level is under the hero's 0.45 m step.

## Frame and ground

- The anchor (27.739343, 85.3878252) is the middle of the temple's outline (way 342842416). The temple is turned with the outline: `yawDeg` -80.5 puts the entrance face toward the east, to the river.
- The ground slopes down to the river. The smooth ground under the podium foot (13.4 m square, 0.5 m grid) is 0.30 m under the anchor at the east corner and 0.39 m over it at the west corner: 0.69 m across the plan.
- The temple is a fitted part (`ground: "fit"`, `fitTo: "low"`): it stands on the lowest smooth ground under its plan. `baseY` -0.25 sets it 0.25 m lower again. West of the site page the visible ground is a terrain card up to 0.35 m under the smooth ground; at `baseY` 0 the north-west corner of the podium stood 0.19 m over it.
- Measured in the game (rays at 104 points 0.15 m inside the podium foot, against the site page and the terrain card): the podium foot is 0.01 m to 0.61 m under the visible ground and nowhere over it. Its lowest level shows on the low east and river side; at the high south-west corner the two lower levels are in the ground.
- The point in `world/heroes/heroes.json` (27.7419, 85.39) is about 300 m north-east of the temple. That file is outside this card's paths.
- The site is a printed page: it follows the ground, so the slope needs no terrace. The Bagmati is a `river` line of half width 3.5 m along the OpenStreetMap centreline.
- The footprint is the yard east of the temple to the river. It stays east of 3 m west of the temple's middle, where the terrain card is flat and up to 0.9 m under the smooth ground: a page there would stand over the card. The tile build removes the OpenStreetMap temple outline, which the temple replaces. A vertical ray scan over the footprint hits no tile building.

## Estimates (no source gives them)

- The height, the storey heights, the taper, the eave overhang and the finial height (from the photos, with a person as the scale).
- The podium: the number of levels and their height.

## Not built

- The bull Nandi, the struts and the torana. The kit has no bull and does not print struts.
- The metal top roof. The kit gilds all roofs of a pagoda or none, so all three are kraft tile.
- The Vishnu Paduka shelter, the stone statues of the compound and the ghats.

## Check

```
bun run pipeline validate x24_y22
bun run pipeline validate --heroes gokarna-mahadev
```
