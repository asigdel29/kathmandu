# Mahabouddha (महाबौद्ध)

Tier C landmark on tile `x16_y12`: the Mahabouddha temple in Patan, a shikhara tower of terracotta brick in a narrow courtyard behind the houses of Sundhara Okubahal Street, with the small Maya Devi shrine next to it. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor (see Frame and ground); x points east, z points south. The temple and the shrine face bearing 126.6° (south-east), toward the covered passage from the street.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Courtyard paving (the site) | `page` | the courtyard round the temple, 13.7 by 16.3 | on the ground |
| Mahabouddha temple | `shikhara`, 14 layers, 4 corner towers, gilt top | 6.95 square at the storey | 3.6 storey, 11.6 tower, then the gilt amalaka and finial: about 18 over the podium foot |
| Temple podium | the shikhara `podium`, 3 levels | 9.95 square at the foot | 0.78 |
| Maya Devi shrine, north-west of the temple | `shikhara`, 8 layers | 1.9 square | 3.2 tower, then the gilt top, on one podium level of 0.26 |

## From the references

- **Form**: a shikhara (sikhara) temple in the style of the Mahabodhi temple of Bodh Gaya, covered in terracotta tiles that each carry an image of the Buddha (Wikipedia, Lonely Planet, visitlalitpur). The recipe is a `shikhara` with four corner towers.
- **Height**: about 18.5 m (60 ft) in all (the study document, visitlalitpur). The recipe builds a 0.78 m podium, a 3.6 m arcaded storey, an 11.6 m tower and the gilt amalaka and finial over it.
- **Plan**: the base is 7.20 by 6.70 m (the study document). The kit builds a square plan; the recipe takes 6.95 m, the mean.
- **Storeys**: a ground floor with the sanctum and an ambulatory behind openings with toranas; on the first floor four miniature temples at the corners round an open terrace (the study document). The recipe builds one arcaded storey and the four corner towers.
- **Entrance**: on the east side, toward the passage from the street; houses stand very close on the north and south sides (the study document, OpenStreetMap way 439041647).
- **Maya Devi shrine**: the tiles left over after the rebuilding of 1934 went into a smaller shrine to Maya Devi in a corner of the courtyard (Lonely Planet, Outlook Traveller). The recipe builds it as a small `shikhara` north-west of the temple. Its plan and height are estimates.

## Roof pitch and steps

- **Tower**: 14 die-cut layers on a curved profile, 0.83 m each, under a gilt amalaka and finial. The corner towers are 0.42 of the tower height.
- **Steps**: the three podium levels are the steps, each 0.26 m high (0.2 m rise and the lid card) and 0.5 m wider per side than the one above. Each level is under the hero's 0.45 m step. A 0.5 m tread is the narrowest the hero climbs: on 0.4 m treads his body meets the level two up and he stops.
- **Main plinth**: the source gives about 0.45 m. The recipe builds 0.78 m in three levels, so that the podium clears the slope (see Frame and ground).

## Frame and ground

- The temple stands on OpenStreetMap node 564129617 (27.6689984, 85.3271415), at the inner end of the covered path way 439041647 ("Mahabuddha Temple") from Sundhara Okubhal Street. OpenStreetMap has no outline of the temple. The anchor (27.6689987, 85.3270828) is 5.8 m west of the temple, on the lowest ground of the courtyard.
- The ground rises toward the east (the front), about 0.05 m per metre. Under the podium foot the smooth heightfield is 0.03 m under to 0.71 m over the anchor (0.5 m grid); the drawn terrain reaches 0.77 m.
- Both parts are fitted to the ground (`ground: "fit"`, `fitTo: "high"`): each stands on the highest ground under its plan, so neither sinks into the slope. In the game the podium foot of the temple stands 0.71 m over the anchor; its three lids are at 0.97, 1.23 and 1.49 m. On the high east side the first level is 0.28 m over the ground, and the hero climbs from the passage to the top level. On the low west side the stone skirt under the podium shows 0.74 m, a wall that the hero does not climb (the temple has no entrance there). The Maya Devi shrine stands 0.24 m over the anchor, its lid at 0.50 m; the ground under it is 0.06 to 0.21 m over the anchor.
- The point in `world/heroes/heroes.json` (27.6716, 85.3273) is about 290 m north of the temple, in another block. Wikipedia gives a point about 21 m east of it, in the houses on the street. That file is outside this card's paths.
- The footprint is the courtyard round the temple (13.7 by 16.3 m, turned with the temple). The next tile build removes the one tile building whose middle is inside it (OpenStreetMap way 643344180, drawn over the temple), which the temple replaces. No other building reaches into it.

## Estimates (no source gives them)

- The position of the Maya Devi shrine in the courtyard, its plan and its height.
- The height of the storey and of the tower; the total matches the 18.5 m of the sources.
- The podium height (0.78 m against the 0.45 m of the source; the slope needs it).

## Not built

- Terracotta. The kit prints shikhara layers in stone grey; the accents are marigold and a deep brick red.
- The Buddha images on each tile, the toranas over the openings, the second temple (Vidyadhari) about 3.7 m to the east, the chaitya and the pillar with the gilt vajra in the courtyard.
- The open terrace on the first floor: the arcaded storey has a lid, and the tower stands on it.

## Check

```
bun run pipeline validate x16_y12
bun run pipeline validate --heroes mahabouddha
```