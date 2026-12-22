# Bhaktapur Durbar Square (भक्तपुर दरबार स्क्वायर)

Tier A landmark on tile `x29_y12`. The recipe `paper.json` builds the middle of the palace square from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`. Nyatapola and Taumadhi Square are a separate hero (`nyatapola`); this recipe does not build them.

## Parts

Sizes in metres, in the hero frame: the origin is the anchor, x points east, z points south. Heights are over the terrace lid.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Terrace (the site) | `terrace` | the footprint, about 115 by 83 | lid 0.2 over the anchor |
| Palace of 55 Windows | `facade`, brick, 27 bays, 3 storeys of 4.2 | 30.3 by 10 | 13.3 with the cornice |
| Lion-gate palace (National Art Gallery) | `facade`, brick, 15 bays, 3 storeys of 3.8 | 44.9 by 10 | 12.1 with the cornice |
| Golden Gate | `pagoda`, 1 tier, gilt roof, brick | 4.4 by 1.6 | 7.3 with the finial |
| Lions at the lion gate | `lion` | a pair, 4.4 apart | 2.0 |
| Vatsala (Nritya Vatsala) | `shikhara`, 4 corner towers, gilt top | podium 6.1 square, 3 levels | 13.6 |
| Siddhi Laxmi | `shikhara`, gilt top | podium 4.8 square, 3 levels | 11.9 |
| Chyasilin Mandap | `pagoda`, 2 tiers, timber | 6.6 square on a platform of 8.2 | 9.8 |
| Yakshesvara (Pashupatinath) | `pagoda`, 2 tiers, brick | 9.3 square on a podium of 15.9 | 13.8 |
| Silu Mahadev (Fasidega) | `shikhara` | podium 21.6 square, 5 levels | 20.3 |
| Bhupatindra Malla column | `column` of 7.0, gilt figure | | 6.7 with the figure |
| Temple stairs | `plinth` | Fasidega 24 steps, Vatsala 10, Siddhi Laxmi 8 | to the podium tops |
| Entry stairs | `plinth`, `fit: "ground"` | the west lane, the north lane, the street east to Taumadhi | to the lid |

## From the references

- **Palace of 55 Windows**: brick, three storeys (Tour Landmarks, Travel Video), about 15 m high (Travel Video). The upper floor has a row of 55 carved windows (Wikipedia, Tour Landmarks). The recipe builds 12.6 m of wall and a 0.7 m cornice.
- **Roof of the palace**: sloped roofs on timber, covered with tiles (LTH paper). The `facade` kit has one flat cornice. It cannot build a pitched roof, so the roof pitch is not built.
- **Golden Gate**: the gilded gate between the two palaces, the entrance to the inner courtyards (Wikipedia). The recipe builds a brick gate block with a door print under a gilt roof, in the mouth of the passage that OpenStreetMap leaves between the two palaces.
- **Lion-gate palace**: two large stone lions stand at its main portal (Wikipedia). The recipe puts one lion card on each side of the middle of its front.
- **Vatsala**: a stone shikhara temple beside the Golden Gate (Wikipedia, In Ticket Global). It fell in 2015 (Wikipedia) and was rebuilt (In Ticket Global).
- **Siddhi Laxmi**: a stone temple with pairs of guardian figures on its steps (Wikipedia, In Ticket Global).
- **Chyasilin Mandap**: an octagonal pavilion of two storeys (Wikipedia). The kit builds square plans, so the recipe builds a 6.6 m square pavilion with two roofs on a platform 8.2 m across, the width of the OpenStreetMap octagon.
- **Yakshesvara**: two roofs (The Longest Way Home), behind Vatsala (Lonely Planet).
- **Silu Mahadev**: a shikhara with a single tapering tower over a square sanctum, on a five-tiered brick platform, with a steep stair on the south (Shneiderman). Bhaktapur.com also counts five levels; Bhaktapur.info counts six. The recipe builds five. Three pairs of guardians stand on the stair: elephants, lions and bulls (Shneiderman, Bhaktapur.info).
- **Column**: a gilt statue of King Bhupatindra Malla on a stone column, facing the palace (Wikipedia, In Ticket Global).

Figures from a source:

- Every plan and position except the column: the OpenStreetMap outlines (ways 1159393576, 185750794, 211082585, 211082584, 495632745, 1159652820). The palace front runs 5.4° clockwise from east-west.
- Tier counts: Yakshesvara and Chyasilin Mandap two, Silu Mahadev five platform levels, the palace three storeys.

Estimates (no source gives them):

- The storey heights, the bay counts and the depth (10 m) of the two palaces.
- The heights of the shikharas, the pagodas and the column.
- The podium levels of Vatsala and Siddhi Laxmi, and the rise of the Silu Mahadev platform (0.9 m a level, 4.8 m in all).
- The side of each temple stair: the south, toward the square.
- The position of the column (OpenStreetMap does not map it): 13 m south-south-west of the Golden Gate.

## Roof pitch and steps

- **Pagodas**: the kit builds each roof as an eave skirt (half the roof height) under a stepped lid (0.74 of the eave plan). Each roof is 0.42 of the height of its storey wall. Chyasilin Mandap: roofs 1.26 m and 1.07 m high, eaves 1.3 m out. Yakshesvara: roofs 1.68 m and 1.43 m high, eaves 2.2 m out. Golden Gate: one gilt roof 1.76 m high, eaves 0.6 m out.
- **Shikharas**: a stepped stack of layers on a curve (14 on Silu Mahadev, 12 on Vatsala, 10 on Siddhi Laxmi), with a gilt amalaka and kalasha.
- **Silu Mahadev stair**: 24 steps of 0.208 m by 0.3 m, 3 m wide, with a 0.4 m parapet. It ends on the top level at 5.0 m over the anchor. The stair is less steep than the platform, so it stays over each lower level.
- **Vatsala stair**: 10 steps of 0.188 m by 0.25 m, 1.8 m wide. **Siddhi Laxmi stair**: 8 steps of 0.19 m by 0.25 m, 1.4 m wide.
- Each podium level of Chyasilin Mandap, Yakshesvara and Siddhi Laxmi is 0.44 m high, so the hero can step up it.

## Frame and ground

- The anchor (27.6721995, 85.4283661) is the middle of the mouth of the passage between the two palaces, where the Golden Gate stands. `rotationDeg` is 0. Each part has its own yaw from its outline.
- The terrain grid under the square is not level. It is highest near the anchor and falls 2 to 3 m toward the west lane, the east end and Silu Mahadev.
- The kit stands every part at one height. A printed page would leave Silu Mahadev and the west palace in the air, so the site is a terrace. Its lid is 0.2 m over the anchor, 0.04 m over the highest ground measured under it (a grid of 0.5 m). Its walls are 0.1 m to 3.2 m high along the edge.
- Three stairs fitted to the ground climb the terrace from the lanes: from the west lane (13 steps), from the north lane (10 steps) and from the street east to Taumadhi (13 steps). Their treads are 0.45 m deep and 0.2 m high. The south footway meets the lid 0.35 m over the ground, one step.
- The footprint covers the two palaces, the five temples, the column and the square in front of them. The next tile build removes the OpenStreetMap buildings whose centres fall inside it: the palace, Silu Mahadev, Siddhi Laxmi, Vatsala, Chyasilin Mandap, Yakshesvara and one small unnamed building north of Yakshesvara (way 1160157266). The recipe rebuilds all of them except the small building.
- The footprint ring starts at its corner behind the palace, (19.5, -17.8). From that start the terrace kit draws its walls on the ring. From some other starts (the corner at (-48.5, -17.8), for one) the kit draws them mirrored north to south.
- The footprint stops short of the long building on the south-east side of the square (way 1160157268), so the tile keeps it.

## Not built

- The Taleju Bell and its stone platform. The kit has no bell.
- The guardian figures up the temple stairs. The kit stands parts at the lid height only, so one pair of lions stands at the foot of the Vatsala and Silu Mahadev stairs.
- The pitched tile roof of the palaces, the balcony of the 55 windows and the different windows of each storey.
- The courtyards behind the palace (Mul Chowk, the Taleju temple) and the Char Dham temples at the west end of the square.

## Check

```
bun run pipeline validate x29_y12
bun run pipeline validate --heroes bhaktapur-durbar-square
```
