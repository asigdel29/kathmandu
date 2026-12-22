# Sundhara (सुन्धारा)

Tier C landmark on tile `x15_y16`. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## From the references

- **Date and builder**: the golden spout (Lu Hiti) was built with the Dharahara by Bhimsen Thapa for Queen Lalit Tripura Sundari in the 1820s (Onlinekhabar: 1825; Rising Nepal: 1828; AroundTrail: 1828-1829). It gave the quarter its name.
- **Form**: a sunken, stepped stone court. A gilded spout and five stone spouts stand metres below the street, and a small goddess shrine stands at the top of each spout (Onlinekhabar, AroundTrail).
- **Now**: the inlet was cut when a mall was built in 2004 and the spouts are dry (Onlinekhabar, AroundTrail).
- **Plan**: OpenStreetMap maps the court as a square of about 29.6 m by 28.9 m (way 70954208), turned 10.7° from east.
- **Photos** (Onlinekhabar): stepped brick walls round a paved floor, a pool with cusped corners, small stone shrines in a row along the pool, and a tall dark stone pillar between them.

## Parts

Sizes in metres, in the hero frame: x east, z south, turned 10.7° (`rotationDeg`) with the OpenStreetMap outline. The court centre is at (-25, 4); the anchor is east of the court (see Ground).

| Part | Kit | Plan | Height |
|---|---|---|---|
| Court floor (the site) | `terrace` | the OpenStreetMap outline 0.6 m in, 28.6 by 27.8, the south-west corner cut 3 m | lid 0.05 over the anchor (world y 8.10), walls 10 down |
| Spout shrines | five `shikhara`, one arcaded storey of 0.9 and a stepped top of 1.1, 2.5 apart in a row on the north side of the floor | 1.0 square | 2.0 and a finial |
| Golden spout shrine | the middle shrine, gilt top | 1.0 square | 2.0 and a gilt finial |
| Stone pillar | `column`, not gilt | 1.0 | 5.5 |

## Ground

- The drawn ground under the court is one flat card at world y 8.00, with a gap band along the west edge where the card steps up to the higher ground (about 10.3). The smooth ground there runs from 8.98 to 10.76.
- A printed `page` follows the smooth ground, so it floated 1-2.7 m over the drawn card (seen in the first frame). The court is a `terrace` instead, with its lid 0.10 m over the card. Its walls reach 10 m down, through the gap band.
- `site.height` cannot be under the anchor's ground, so the anchor is 25 m east and 4 m north of the court centre (court frame), where the smooth ground (8.05) equals the card (8.02). The lid is 0.05 over it.
- The court now lies 2.3 m under the drawn ground on its west side and level with it on the east.
- The walk follows the smooth ground (a game limit): in the court the hero walks 0.9 to 2.7 m over the lid. The hero's drawn foot stays on the lid.

## Frame

- Anchor: 27.7008231, 85.3127073 (see Ground). The point in `world/heroes/heroes.json` (27.7009, 85.3124) is in the court, 5 m west and 8 m north of its centre.
- The footprint is the court. No OpenStreetMap building is in it. The Dharahara plaza footprint is south-west; the two do not overlap (the court is 0.6 m inside the OpenStreetMap outline for this).

## Not built

- The sunken stepped walls: the kit cannot cut the ground. The court is sunken only where the drawn ground is higher (the west side).
- The pool: a terrace lid prints paving only, and a page floats here (see Ground).
- The spouts themselves and the goddess figures: the kit has no spout or figure piece. The shrines stand for the spouts, the gilt one for the golden spout.
- Shrine spacing, the pillar's height and the side of the court the spouts are on are read from the photos, not from a survey.

## Check

```
bun run pipeline validate --heroes sundhara
bun run pipeline validate x15_y16
```
