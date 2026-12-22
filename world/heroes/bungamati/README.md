# Bungamati (बुङ्गमती)

Tier C landmark on tile `x13_y06`: the temple of Rato Machhindranath (Bunga-dya) in the courtyard of Machhindranath Bahal, Bungamati, the Newar village of woodcarvers south of Patan. The recipe `paper.json` builds the temple and the paved court round it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, the middle of the temple's OpenStreetMap outline (way 363529870); x points east, z points south. Heights are over the terrace lid unless the row says otherwise.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Court (the site) | `terrace` | the paved court round the temple, inside Machhindranath Bahal (way 442472145), clear of the houses round it | lid 0.98 over the smooth ground at the anchor, 0.12 over the drawn ground |
| Plinth | the shikhara's `podium`, 2 levels of 0.68 m | 10.8 by 10.8 at the foot (the OpenStreetMap outline), 9.4 by 9.4 at the top | 1.36 |
| Veranda | one arcaded storey | 8 by 8 | 3.2 over the plinth top |
| Tower | `shikhara`, 16 die-cut layers, 4 corner towers, gilt finial | 6.9 wide at its foot | 9.1, then the gilt amalaka and kalasha: 15.9 to the tip |
| Front stair | `plinth`, 7 steps of 0.194 m, 0.3 m treads, 3 m wide | on the west face, climbing east (along the temple's axis) | from the lid to the plinth top |
| Court stair | `plinth`, `fit: "ground"`, rise 0.16, 0.3 m treads, 3 m wide | on the west edge of the court, toward the footway from the village | from the ground to the lid |

The temple is turned 12 degrees clockwise (`yawDeg` 12), as its outline is.

## From the references

- **Form**: "a rare example of a freestanding sikhara-style Buddhist temple", in "an open courtyard bordered by traditional homes and religious rest houses"; "the temple rests on a two-level plinth, with the upper level approximately four and a half feet above ground"; "the sanctum ... is surrounded by a narrow veranda supported by stone pillars"; "the sikhara spire rises to about thirty feet, crowned by a golden gajur"; "eight smaller sikharas ... surround the main structure" (Republica). The recipe builds a plinth of 2 levels, 1.36 m, an arcaded storey for the veranda, a 9.1 m tower with a gilt finial and 4 corner towers.
- **Plan**: the OpenStreetMap outline is a square of about 10.8 m, turned 12 degrees; the recipe takes it as the plinth foot.
- **Photos**: the photos before 2015 (Wikimedia Commons) show a white plastered tower over a colonnade of stone pillars on a stone plinth, with a stair up the front, in a stone-paved court among brick houses. The temple fell in the 2015 earthquake and has been rebuilt to its old design (Kathmandu Post, Republica).

## Frame and ground

- The point in `world/heroes/heroes.json` (27.6286, 85.3037, tile x14_y06) is about 195 m east-south-east of the temple. The temple is on tile x13_y06; `hero.json` gives that tile.
- The smooth ground over the court falls from +1.27 m (south-east) to -1.52 m (north-west) against the anchor. The drawn ground here is one flat card layer at +0.86 over the whole court. A printed `page` site was under that card over most of the court, so the site is a `terrace` with its lid 0.12 m over the card (0.98 over the anchor's smooth ground) and walls reaching 3 m under the lid. The temple and the front stair stand on the lid.
- The walker climbs on the smooth ground. On the south and east sides the smooth ground is within 0.45 m of the lid, and the hero walks onto the court. On the west side it is up to 1.8 m under the lid: the court stair (`fit: "ground"`, 0.16 m rises) takes the hero up from the footway (way 310189120) that comes from the village steps in the north. The stair is inside the card; only its top treads show.
- The footprint is convex and clear of the houses of the bahal (the nearest, 1.4 m on the east). The tile building that is the temple's own outline is removed by the tile build. A vertical ray scan over the footprint (1 m grid) hits no tile building and no terrain card.

## Estimates (no source gives them)

- The direction of the front: the court is widest on the west and south of the temple, and the recipe puts the front stair on the west face.
- The height of the veranda storey, the width of the tower, the plinth level heights (4.5 ft for the two together, from Republica), the number of front steps.

## Not built

- The white plaster of the tower: the kit's shikhara is ribbed stone.
- Eight small corner sikharas: the kit has at most 4.
- The brass toranas, the four Vishnu emblems on the spire, the five-fold umbrella, the lions and the long stair at the entrance of the court, the rest houses and the Luta Baha shrine.

## Check

```
bun run pipeline validate x13_y06
bun run pipeline validate --heroes bungamati
```
