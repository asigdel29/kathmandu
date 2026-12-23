# Kumbeshwar (कुम्भेश्वर)

Tier C landmark on tile `x16_y13`: the five-roofed Shiva temple of Kumbheshwar in Patan and the pond of its compound. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor (see Frame and ground); x points east, z points south. Heights are over the anchor.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Paving and pond (the site) | `page` with a `river` line | the temple yard and the paving north of it to the pond | on the ground |
| Kumbheshwar temple | `pagoda`, 5 tiers, kraft tile roofs, brick | 7.6 by 8.0 at the lowest storey | 20.7 to the top roof, 23.3 with the finial |
| Plinth | the pagoda's `podium`, 3 levels | 11.1 by 11.5 at the foot | 0.93 |

## From the references

- **Tiers**: five storeys, each under its own roof. It is one of the two free-standing five-storey temples of the valley, with Nyatapola (Wikipedia, Brundlmayer, Lonely Planet). The recipe is a `pagoda` of 5 tiers.
- **Height**: about 23 m in all (Regmi, quoted by Brundlmayer). The recipe builds 0.93 m of plinth, 19.75 m of storeys and roofs, and a 2.5 m finial: 23.3 m.
- **Plan**: the base of the temple is 7.6 by 8 m. Its narrow sides face north and south, and the entrance is on the north side (Brundlmayer, after Wiesner). The recipe builds 7.6 m along the north and south faces and 8.0 m from north to south.
- **Plinth**: a rectangular platform of about 11.1 by 11.6 by 0.6 m (Brundlmayer); a plinth of three levels (Nepalese Culture, 2023). The recipe builds 3 levels, each 0.31 m high (0.25 m rise and the lid card) and 0.58 m wider per side than the one above, 11.08 by 11.48 m at the foot. Each level is under the hero's 0.45 m step.
- **Pond**: the interior pond (kunda) of the compound, said to be fed from Gosainkunda (Wikipedia, Brundlmayer, Lonely Planet). The outline is OpenStreetMap way 1268595058, 12.1 by 11.4 m, north of the temple.

## Roof pitch and steps

- **Roofs**: the kit builds each roof as an eave skirt (half the roof height) under a stepped lid (0.74 of the eave plan). Each roof is 0.42 of its storey wall: 1.58, 1.34, 1.14, 0.97 and 0.82 m high over storeys of 3.75, 3.19, 2.71, 2.30 and 1.96 m (`shrink` 0.85). Each plan is 0.85 of the one below (`taper`): 7.6, 6.5, 5.5, 4.7 and 4.0 m wide. The eaves stand 2.0 m out at the lowest roof and 1.57 m at the top one, so the roofs nearly hide the storeys, as on the temple.
- **Steps**: the three plinth levels are the steps; there is no separate stair.

## Frame and ground

- The temple stands in the middle of the OpenStreetMap outline of its yard (way 330231082, 22.6 by 20.5 m), turned with it: the yard, the pond and the compound are drawn 34° off the compass in OpenStreetMap. The entrance face looks toward bearing 34°, the side of the pond. `yawDeg` is -145.93.
- The ground under the plinth foot rises 0.8 m from the north-west side to the south corner (smooth heightfield, 0.5 m grid). The kit stands the temple at the height of the anchor. The anchor (27.6765641, 85.3259837) is the lowest ground by the north-west foot of the plinth, 6.5 m west-north-west and 3.0 m north-north-east of the temple's middle. So the plinth foot is 0.03 m to 0.82 m under the ground and nowhere over it, and the lowest storey stands 0.11 m clear of the highest ground. On the low north-west side the whole plinth shows (0.93 m); at the high south corner the lower levels are in the ground.
- The point in `world/heroes/heroes.json` (27.6769, 85.324) is about 200 m west of the temple, in another block. That file is outside this card's paths.
- The site is a printed page: the paving follows the ground, so the slope needs no terrace. The pond is a `river` line of half width 2 m: an inset rectangle and a line through its middle, 3 m in from the outline, so the water fills the pond and the stepped stone edge is the last metre.
- The footprint is the yard outline and the paving north of it to the pond. It stops short of the buildings on its west side. The next tile build removes only the OpenStreetMap yard outline (way 330231082), which the temple and its plinth replace.

## Estimates (no source gives them)

- The position of the temple in its yard (the middle) and its turn (the yard's).
- The storey heights, the taper, the eave overhang and the finial height. The total matches the 23 m of the source.
- The height of each plinth level (the source gives 0.6 m in all; the slope needs 0.93 m).

## Not built

- The gilded bull Nandi, about 1 m high, before the north entrance (Brundlmayer). The kit has no bull.
- The copper top roof (Brundlmayer). The kit gilds all roofs of a pagoda or none, so all five are kraft tile.
- The second pond (Konti Hiti), the Bagalamukhi and Bhairav temples of the compound, the railings round the pond, the struts and the balcony of the lowest roof.

## Check

```
bun run pipeline validate x16_y13
bun run pipeline validate --heroes kumbheshwar
```
