# Birendra International Convention Centre (बिरेन्द्र अन्तर्राष्ट्रिय सम्मेलन केन्द्र)

Tier C landmark on tile `x18_y15`: the convention centre in New Baneshwor, the home of Nepal's parliament from 2008 until the fire of 9 September 2025. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, the middle of the main hall; x points east, z points south. Every building part is turned 8.6 degrees clockwise (`yawDeg` 8.6): the front faces 188.6 degrees, onto the plaza and the fountain. Heights are over the terrace lid, which is 2.28 m over the anchor ground.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Terrace (the site) | `terrace`, lid 2.28 over the anchor | the building and a 1.5 m margin, 141 by 87 | stone walls 16.1 down from the lid |
| West and east wings | `facade`, 12 bays, 2 storeys of 4.6, arcade, white plaster | 54.3 and 54.1 along the front, 58.9 deep | 9.99 |
| Main hall | `facade`, 7 bays, 3 storeys of 4.1, white plaster | 33.4 by 51.8, behind the entrance | 13.09 |
| Entrance block | `facade`, 5 bays, 3 storeys of 4.6, arcade | 22.1 by 21.6, in the middle of the front | 14.59 |
| Entrance roof | `pagoda`, 1 tier, kraft tile roof, timber frieze, 2 m finial | 20 by 19.5 storey, eaves 24.1 by 23.6 | eave 14.64, roof top 19.13, 21.2 with the finial |
| Two front pavilions | `facade`, 2 storeys of 5.0, and a `pagoda` roof | 10.2 and 10 by 11.5, either side of the entrance | 10.79, 13.4 to the roof top |
| Porch | `facade`, 1 storey of 4.5, arcade, and a `pagoda` roof | 7.7 by 11.8, in front of the entrance | 5.29, 7.0 to the roof top |
| End pavilions | `facade`, 2 storeys of 5.5, and a `pagoda` roof | 9.9 and 9.7 by 10, at the west and east ends | 11.79, 13.4 to the roof top |
| Front stair | `plinth`, 39 steps, rise 0.21, 0.3 m treads, 6 m wide | from the plaza card to the terrace edge in front of the porch, climbing north, 11.7 m long | 8.19 |

## From the references

- **Form**: a long white front of two wings, each with an arcade on the ground storey, a raised entrance block in the middle under a hipped tile roof with a finial, a smaller roofed pavilion either side of it, a porch with its own roof, roofed pavilions at the ends, and a tall plain hall behind (Wikimedia Commons photos of the front and of the east side). The complex mixes Nepalese and modern forms (Wikipedia).
- **Plan and heights**: OpenStreetMap way 1174359050 (the whole building, 10 m), its parts 1174359043 (the hall, 13 m) and 1174359044 (the entrance block, 19 m with a 4.5 m pyramidal roof), and 1175285784 (the west end pavilion, 13 m with a 1.5 m roof). The recipe takes the plans of the wings, the hall, the entrance block, the pavilions and the porch from these outlines.
- **History**: built with a grant from China, construction from 1989, handed over in 1993 (The Star, 2026; Wikipedia). It housed the parliament until it was set on fire during the protests of 9 September 2025; in March 2026 it stood as a burnt shell with no repair started (The Star). The recipe builds the building's form as it stands, not the fire damage.

## Roof pitch and steps

- **Roofs**: the kit's eave skirt under a stepped lid. The entrance roof is 4.5 m high (OpenStreetMap `roof:height`), from a storey of 10.7 m whose walls stand inside the entrance block, so only the roof and the dark timber frieze under the eaves show. The eaves stand 1 m out from the walls. The pavilion, porch and end roofs follow the same rule (2.5, 1.7 and 1.5 m high).
- **Steps**: none in the references. The stair is there because the terrace lid stands over the plaza (see Frame and ground).

## Frame and ground

- The anchor is the point in `world/heroes/heroes.json` (27.6898, 85.3374), which is on the main hall, 21 m north of its south wall.
- The site is on a rise: the game draws it as card layers 8 m apart. The smooth ground under the building is 5.5 m under the anchor at its lowest and 0.36 m over it at its highest; the visible card tops under it are 2.16 m over the anchor (the middle) and 5.84 m under it (the front and the ends), and down to 13.4 m under it at the corners of the footprint. A per-part fit follows the smooth ground and would sink the middle 1.8 m into the upper card. The recipe stands everything on a `terrace` instead: the lid is 0.12 m over the upper card top, and the walls reach 16.1 m down, past the lowest card under the footprint. The lid is a stone plinth up to 8 m high at the front.
- The front stair climbs from the plaza to the terrace edge in front of the porch. The plaza in front of the terrace is drawn as the card 5.84 m under the anchor ground (world y 16.00), while the smooth ground there is 2.5 to 3.2 m higher. The stair stands on that card: its foot is at 5.91 under the anchor (0.07 m into the card) and 39 steps of 0.21 m reach the lid. Measured with horizontal rays from 1 m beside each flank and in front of the foot (49 rays): every ray meets the stair at the drawn ground, so nothing floats. Its upper east corner runs into the upper card, as the terrace does.
- The hero walks up the stair from the plaza onto the lid and down again (see the PR). The walk follows the smooth ground, which is over the lower treads, until the treads rise past it about 6 m up from the foot (a game limit).
- The tile build removes the OpenStreetMap outline 1174359050, whose middle is on the footprint. A vertical ray scan over the footprint (1 m grid) hits the hero's parts and the terrace lid, and bare ground at a few points on the edge; no tile building stands on the site.

## Not built

- The courtyards inside the wings and the skylights of the east wing (each wing is one block with a flat roof).
- The stone cladding, the carved timber struts under the eaves and the round windows; the kit prints plaster walls with windows.
- The fountain, the flag poles and the gardens of the plaza, and the fire damage of 2025.

## Check

```
bun run pipeline validate x18_y15
bun run pipeline validate --heroes bicc
```
