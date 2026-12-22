# Seto Machhindranath (सेतो मच्छिन्द्रनाथ)

Tier B landmark on tile `x14_y17`: the temple of Seto Machhindranath (Janabaha Dyo) in the court of Jana Bahal, Kel Tole, between Asan and Indra Chowk. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, the middle of the temple's OpenStreetMap outline; x points east, z points south. The temple is turned with its outline: its sides run at 17° and 107°, and the door faces east-south-east (bearing 107°), toward the gate passage from Kel Tole.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Paved court (the site) | `page` | the open court between the houses, 30.0 by 26.0 | on the ground |
| Seto Machhindranath temple | `pagoda`, 2 tiers, gilt roofs, brick | 8.4 by 8.4 at the lowest storey | 11.4 to the top roof, 14.2 with the finial, over the podium top |
| Plinth | the pagoda's `podium`, 3 levels | 11.4 by 11.4 at the foot | 0.9 |
| Lions at the door | `lion`, a pair 3.0 apart | 6.6 m out from the middle, on the door axis | 1.2 |
| Kanak Chaitya, in front of the temple | `stupa`, no flags | 2.2 dome on a 3.0 m plinth | 4.7 |
| Pillars with gilt figures | `column`, 2 | north-east and south-east of the chaitya | 4.3 |
| Votive chaityas | `stupa`, 2 at 0.6 scale, no flags | west and south of the temple | 2.4 |

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Tiers | 2 roofs of gilded copper under one pinnacle | INTACH project page; Government of India conservation sheet; Wikimedia Commons photos |
| Plinth | about 3 ft (0.9 m) high, with a veranda round the temple | Jana Bahal descriptions (INTACH survey) |
| Front | the main facade faces east; a pair of lions guards the door | INTACH survey; Commons photos |
| Court | stone paving, small chaityas and stone pillars with Buddhist figures; the Kanak Chaitya, a whitewashed mound, stands in front of the temple | INTACH project page; en.wikipedia (Jana bahal) |
| Plan and axis | outline 11.3 m by 11.4 m, sides at 17° and 107° | OpenStreetMap way 111984917 |
| Court outline | the circuit path round the temple and the houses on each side | OpenStreetMap way 1547755132 and the building outlines round it |

- **Height**: no source gives it. The recipe uses an estimate from the photos, with a person as the scale: a lower storey about 5 m high behind the iron grille of the veranda, a small upper storey, and a tall gilt pinnacle; about 15 m to the tip (the recipe builds 15.1 m over the podium foot).

## Roof pitch and steps

- **Roofs**: two gilt tiers (`taper` 0.65, `shrink` 0.55): storeys of 5.2 and 2.86 m, plans of 8.4 and 5.5 m. The roofs are 2.18 and 1.20 m high (0.42 of the storey wall). The eaves stand 1.9 m out at the lowest roof, so it spans 12.2 m, a little over the 11.4 m outline. A 2.6 m finial.
- **Steps**: the three podium levels (0.24 m rise and the lid card, 0.3 m each, 0.5 m wider per side than the one above) are the steps; there is no separate stair. Each level is under the hero's 0.45 m step.
- The lowest storey is 5.2 m so that the kit prints one bay with the door in the middle of the front; at 4.6 m it prints two bays and the door stands 2.1 m off the middle, away from the lions.

## Frame and ground

- The anchor (27.7066737, 85.3102176) is the middle of the temple's outline (way 111984917). The point in `world/heroes/heroes.json` (27.7067, 85.3102) is 3.4 m from it.
- The smooth ground rises to the south: 0.74 m across the podium foot (15.73 m to 16.46 m world height). Every part is fitted (`ground: "fit"`, `fitTo: "low"`): it stands on the lowest ground under its own plan.
- Measured in the game (rays at 40 points 0.15 m inside the podium foot, against the site page): the foot is 0.08 m to 0.82 m under the visible ground and nowhere over it. All three levels show at the north-west corner; at the south-east corner only the top level shows.
- The site is a printed page: it follows the ground, so the slope needs no terrace. The ring is convex and stays inside the court; along the north and west it runs up to 1.1 m under the edges of three houses, which stand on it (a vertical ray scan over the court hits roofs at 4 points, all within 0.7 m of the ring). The tile build removes the OpenStreetMap outline of the temple, which the recipe replaces, and no other building.

## Estimates (no source gives them)

- The height, the storey heights, the taper, the eave overhang and the finial.
- The podium levels, the size of the Kanak Chaitya, the height of the pillars and the places of the pillars and the two small chaityas.

## Not built

- The iron grille of the veranda, the struts with Bodhisattva figures, the metal banners hanging from the roofs and the torana over the door. The kit prints none of these.
- The metal canopy over the Kanak Chaitya, the bronze figures and most of the thirty-odd votive chaityas of the court. The `stupa` kit prints a harmika with eyes even on a small chaitya.
- The gate of the bahal on Kel Tole and the Kwapa Dyo shrine opposite the temple: the court's houses come from the tile.

## Check

```
bun run pipeline validate x14_y17
bun run pipeline validate --heroes seto-machhindranath
```
