# Dattatreya (दत्तात्रय)

Tier C landmark on tile `x30_y12`: the three-roofed Dattatreya temple at the east end of Tachupal square, Bhaktapur, with its west porch, its front stair and the Garuda column before it. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, the middle of the temple's square plan; x points east, z points south. Heights are over the podium foot unless the row says otherwise.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Paving (the site) | `page` | the east end of the square, the temple and the lanes round it | on the ground |
| Dattatreya temple | `pagoda`, 3 tiers, kraft tile roofs, timber body | 10.6 by 10.6 at the lowest storey | 14.0 to the top roof, 16.05 with the finial |
| Plinth | the pagoda's `podium`, 3 levels | 13.0 by 13.0 at the foot, 11.4 by 11.4 at the top | 1.5 |
| West porch | `facade`, 5 bays, 2 storeys, brick, arcade | 10.6 along the west face, 2.65 deep, on a stone base at the plinth top | 3.3 over the plinth top |
| Front stair | `plinth`, 9 steps of 0.18 m, 0.3 m treads, 3 m wide | in front of the porch, climbing east | 1.62 |
| Lions | `lion` pair, 1.5 m | either side of the stair foot | on the ground |
| Garuda column | `column`, 6.1 m, gilt figure | 17 m west of the temple's middle, 2 m north of its axis | on the ground |

## From the references

- **Form**: a three-storey *sattal* (rest house) of square plan, converted to a temple; each upper storey a smaller square under its own roof (Slusser and Vajracharya, *Two Medieval Nepalese Buildings*, Artibus Asiae 1974). Three roofs of tile on carved struts (Rethinking The Future). The recipe is a `pagoda` of 3 tiers.
- **Plan**: square, 38 ft 8 in (11.8 m) on each side with the plinth, which runs as a 2 ft (0.6 m) shelf round the building (Slusser). The recipe builds the lowest storey 10.6 m square and the plinth top 11.4 m square (the kit's least step out per level is 0.4 m).
- **Porch**: a two-storey porch on the west face, slightly more than 10 ft (3 m) deep, across the full width of the building, added in 1849 (Slusser). The recipe builds a brick `facade` of 2 storeys with a ground arcade, 2.65 m deep (the plinth top takes the rest), along the 10.6 m west face.
- **Plinth**: three plinth levels (Rethinking The Future). The recipe builds 3 levels of 0.5 m (0.44 m rise and the lid card).
- **Stair and guardians**: the main stair rises to the porch on the west and is guarded by stone wrestlers, about 10 ft (3 m) high, with two stone lions behind them (Rethinking The Future; Wikimedia Commons). The photo of the front shows about ten steps. The recipe builds 9 steps of 0.18 m and the lion pair at the stair foot.
- **Column**: a stone pillar of about 20 ft (6.1 m) before the temple, with a kneeling Garuda on top (Rethinking The Future; Slusser). The recipe builds a 6.1 m `column` with its gilt figure.
- **Facing**: the temple faces west, onto the square (Rethinking The Future: the temple is aligned east and west; Slusser: the porch is on the west façade). `yawDeg` 90.

## Roof pitch and steps

- **Roofs**: the kit's eave skirt under a stepped lid. Storeys of 3.3, 2.9 and 2.6 m (`shrink` 0.88), plans of 10.6, 7.3 and 5.0 m (`taper` 0.69), eaves 1.5 m out: the roofs span 13.6, 10.3 and 8.0 m, 1 : 0.76 : 0.59, as the photo from the square shows them (about 1 : 0.76 : 0.55). A 2 m finial.
- **Steps**: the front stair (9 steps of 0.18 m) is the way up. The plinth levels are 0.5 m, over the hero's 0.45 m step: they are a plinth, not a stair, as on the temple.

## Frame and ground

- OpenStreetMap has the temple as a point (node 11365112169) and no outline; a building outline (way 1154516433) is drawn over the south half of the temple's place. The anchor (27.6735523, 85.435389) is 3 m east and 1.5 m north of the point: the middle of the dark square roof in aerial imagery, between the row of buildings to the north (its edge is 8 m north of the anchor) and the square to the west. The imagery places the roof to about 2 m; the place is an estimate.
- The point in `world/heroes/heroes.json` (27.6731, 85.4349) is about 70 m south-west of the temple. That file is outside this card's paths.
- The ground falls to the east. The smooth ground under the plinth foot (13 m square, 0.5 m grid) is 0.40 m over the anchor at the north-west corner and 0.29 m under it at the east side: 0.69 m across the plan.
- The temple is a fitted part (`ground: "fit"`, `fitTo: "high"`): the plinth foot stands on the highest ground under it (0.41 m over the anchor), and a stone skirt under the plinth reaches down to 0.3 m into the lowest ground. The whole plinth shows on every side; on the east side the skirt shows up to 0.69 m under it.
- The porch is a fitted part on the highest ground under its plan (0.44 m) with `baseY` 1.464: its base is level with the plinth top (1.90 m over the anchor), and its skirt is the stone base under it down into the ground.
- The stair stands at `baseY` 0.283 (`fit: "none"`, `at` its foot) so that its top tread ends at the porch base, 1.90 m over the anchor. Its foot is 0.05 m to 0.12 m in the ground. The lions and the column are fitted on the lowest ground under them (`fitTo: "low"`); the lions are 0.09 m in the ground.
- The footprint is the east end of the square, the temple and the lanes on its north, east and south sides. The tile build removes the OpenStreetMap outline 1154516433, whose middle is on the temple's place. A vertical ray scan over the footprint (1 m grid) hits no tile building.

## Estimates (no source gives them)

- The height. Slusser gives Kasthamandap as about 66 ft wide and as high, and Dattatreya as a third smaller; the photo from the square gives about 1.1 times the lowest roof's width. The recipe builds 16.05 m to the finial tip.
- The storey heights, the taper, the eave overhang and the finial; the plinth level height and the porch height (it stays under the lowest eave).
- The place of the temple (see Frame and ground) and of the Garuda column.

## Not built

- The stone wrestlers Jayamal and Pattamal, about 3 m high, at the stair foot. The kit has no human figure; the lion pair stands where the guardians are.
- The half cupola over the porch, the tiled roof of the porch (the kit's `facade` has a flat cornice), the struts, the lattice windows, the conch and discus pillars, the trident and the 216 lamp rails.
- The way into the porch: the stair ends at the porch's arcade, which is a solid card block.

## Check

```
bun run pipeline validate x30_y12
bun run pipeline validate --heroes dattatreya
```
