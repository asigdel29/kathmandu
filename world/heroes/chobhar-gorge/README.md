# Chobhar Gorge: Jal Binayak (जलविनायक)

Tier C landmark: the Jal Binayak temple of Ganesh at Chobhar, on the bank of the Bagmati where the river leaves the valley through the Chobhar gorge. The recipe `paper.json` builds the temple and its courtyard from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor (see Frame and ground); x points east, z points south. The temple's long axis runs at bearing 26° (north-north-east), and its entrance looks south-west. Heights are over the terrace lid.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Courtyard (the site) | `terrace` | the OpenStreetMap outline of the temple compound, about 33 by 28 | lid 0.12 over the drawn ground |
| Jal Binayak temple | `pagoda`, 3 tiers, kraft tile roofs, brick | 6.6 by 8.2 at the lowest storey | 11.3 to the top roof, 13.5 with the finial, over the podium |
| Podium | the pagoda's `podium`, 2 levels | 10.0 by 11.6 at the foot | 0.52 |
| Cloister on the east side, facing the court | `facade`, white plaster, ground-storey arcade, 11 bays, 2 storeys of 3.0 | 31.3 by 6.9 | 6.0 with the cornice |

## From the references

- **Tiers**: a three-tiered (three-roofed) pagoda (Kirtipur heritage page, HoneyGuide, KTM Guide, AroundTrail). The recipe is a `pagoda` of 3 tiers with kraft tile roofs, brick walls and a gilt finial: the gilded pinnacle added in 1669 by Srinivas Malla of Patan (Wikipedia, AroundTrail).
- **Struts**: carved struts with the eight Bhairavs and the eight Ashta Matrikas, Ganesh on the struts of the lowest roof (HoneyGuide, AroundTrail). The kit prints struts and carved windows on each storey.
- **Entrance**: the temple's entrance faces south-west (Nepal Traveller, "A Divine Sanctuary"). The pagoda's front looks toward bearing 206°, along the long side of its OpenStreetMap outline.
- **Courtyard**: the pagoda stands in a rectangular courtyard enclosed by whitewashed cloisters in a European style (Nepal Traveller). The recipe builds the cloister on the east side of the compound, where OpenStreetMap draws a long building (way 342753225, 31.3 by 6.4 to 7.3 m), as a white `facade` with an arcade on the ground storey, facing the court.
- **Plan**: the OpenStreetMap outline of the temple (way 1559324575) is about 10.3 by 13.7 m. The recipe builds a podium of 10.0 by 11.6 m at the foot under a lowest storey of 6.6 by 8.2 m.

## Roof pitch and steps

- **Roofs**: the kit builds each roof as an eave skirt (half the roof height) under a stepped lid. Each roof is 0.42 of its storey wall: 1.34, 1.10 and 0.90 m high over storeys of 3.2, 2.62 and 2.15 m (`shrink` 0.82). Each plan is 0.78 of the one below (`taper`): 6.6 by 8.2, 5.1 by 6.4 and 4.0 by 5.0 m. The eaves stand 1.5 m out at the lowest roof. The finial is 2.2 m.
- **Steps**: the two podium levels are the steps, each 0.26 m high (0.2 m rise and the lid card) and 0.85 m wider per side than the one above, under the hero's 0.45 m step. There is no separate stair.

## Frame and ground

- The compound is OpenStreetMap way 136446703 (Jal Binayak Temple, Wikidata Q13181210). The temple is way 1559324575 inside it. The compound is on tile `x12_y10`. The point in `world/heroes/heroes.json` (27.6612, 85.2918, tile `x12_y11`) is about 345 m north-north-west of the temple, on the hill. That file is outside this card's paths.
- The page prints the hillside as card layers every 8 m. The whole compound is on one layer: the drawn ground under the footprint is flat (1 m grid), except one point at the river corner, 0.55 m lower. The ground model falls 4.0 m across the compound, from the west side (3.75 m over the layer top) to the river side (0.21 m under it).
- A part stands at the anchor height, on the terrace lid, and the lid cannot be lower than the ground model at the anchor. The ground model follows the slope, not the drawn layer, so the per-part ground fit would stand the parts up to 3.75 m over the drawn ground. The recipe uses no ground fit. The anchor (27.6582612, 85.2932425) is a point of the compound where the ground model is level with the layer top: 17 m east-south-east of the temple's middle, under the cloister. The lid is 0.04 m over the anchor and 0.12 m over the layer top; its walls reach 0.9 m under it (0.23 m under the low point at the river corner). The temple, its podium and the cloister stand on the lid.
- The footprint is the compound outline. It is convex. The next tile build removes the two tile buildings whose middle is inside it: the temple (way 1559324575) and the cloister (way 342753225), which the recipe replaces.

## In the game

- On foot the walk height follows the ground model, which is up to 3.75 m over the lid here. The game draws the hero at the layer top (foot lift), 0.12 m under the lid. Near the temple the walk height is about 2 m over the podium, so the eaves of the lowest roof stop the hero about 0.6 m before the podium foot. That comes from the game code (the walk height and the foot lift ignore a hero surface under the ground model), not from this recipe.

## Estimates (no source gives them)

- The storey heights, the taper, the eave overhang and the finial height. The temple is modest in scale (Nepal Traveller).
- The plan of the lowest storey and the podium inside the OpenStreetMap outline of the temple.
- The cloister's storeys and bays. An old photograph shows a two-storey white arcaded building between the temple and the river (AroundTrail).

## Not built

- The bronze rat, Ganesh's vehicle, in the courtyard facing the shrine (HoneyGuide, KTM Guide). The kit has no figure.
- The Uma-Maheshwor image on the eastern platform, the bells, the smaller shrines, the cloisters on the other sides of the court (OpenStreetMap draws none), the ghats and the suspension bridge of 1903 over the gorge.

## Check

```
bun run pipeline validate x12_y10
bun run pipeline validate --heroes chobhar-gorge
```