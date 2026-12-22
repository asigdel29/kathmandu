# Mahankal (महाङ्काल)

Tier C landmark on tile `x20_y20`: the Mahankal shrine at the north-east corner of Mahankal park (Mahankal Chaur), Boudha, Kathmandu-6, between the paved path along the park and Mahankal Marg. The recipe `paper.json` builds it from the landmark kit (`ensemble`). There is no model file. The sources are in `hero.json` `references`.

## Parts

Sizes in metres. The hero frame has its origin at the anchor, the OpenStreetMap point of the temple; x points east, z points south. Heights are over the terrace lid unless the row says otherwise.

| Part | Kit | Plan | Height |
|---|---|---|---|
| Forecourt (the site) | `terrace` | the strip between the park path (west), the row of houses (north) and Mahankal Marg (south-east) | lid 1.18 over the smooth ground at the anchor, 0.12 over the drawn ground |
| Shrine | `facade`, 3 bays, 1 storey, brick, arcade | 4.0 along the front by 2.4 deep, front on x = 0, facing west | 3.8 |
| Shrine house | `facade`, 3 bays, 1 storey, cream plaster | 3.4 by 4.8 deep, north of the shrine, same front line | 3.0 |
| Stone step | `plinth`, 2 steps of 0.16 m, 0.45 m treads, 3 m wide | in front of the shrine, climbing east | 0.32 |
| Forecourt stair | `plinth`, `fit: "ground"`, rise 0.16, 0.3 m treads, 3 m wide | on the west edge, from the park path | from the ground to the lid |

## From the references

- **Place**: OpenStreetMap has the temple as a point (node 4924701487, "महांकाल मन्दिर", Mahankal Margh, Mahankal 6). It stands at the east corner of Mahankal park (way 1093143117), 4 m east of the paved park path (way 1093143116) and its gate, and 7 m north-west of the middle of Mahankal Marg (way 32132990, 7 m wide). The point in `world/heroes/heroes.json` is the same point.
- **Form**: the photos of the Boudha Mahankal Jatra (Gorkhapatra, August 2025) show the image of Mahankal as a black stone relief about two people high, in a carved stone frame, set in a brick wall, with a single-storey cream plaster house with a dark band beside it. The Boudhanath Area Development Committee installed the image in 2024 (Dakshya Khabar). The recipe builds the brick wall as a one-storey brick `facade` with three arched bays and the house as a cream `facade`.
- **Facing**: the shrine faces west, onto the path and the gate of the park, which is where the photos show the crowd.

## Frame and ground

- Aerial imagery (ESRI, Bing) shows only tree crowns over the point; it gives no outline. The plan sizes are estimates that fit the space between the path, the houses and the road.
- The smooth ground is flat over the site: from 0.05 m under to 0.12 m over the anchor. The drawn ground here is the 8 m card layer, 1.06 m over the smooth ground at the anchor (`stepOffsetAt`), the same over the whole site. A part fitted to the smooth ground would stand 1.06 m in the card, and a printed `page` site is hidden under it. So the site is a `terrace` with its lid 0.12 m over the drawn ground (1.18 over the anchor's smooth ground) and walls reaching 2 m under the lid. The parts stand on the lid.
- The walker climbs on the smooth ground, 1.18 m under the lid: the forecourt stair (`fit: "ground"`, rise 0.16) takes him up from the park path. It is inside the card; only its top tread shows.
- The footprint is convex and keeps 0.5 m clear of the road edge. Its north edge is south of the houses and of their awnings. A vertical ray scan over the footprint (1 m grid) hits no tile building and no terrain card: only the hero.

## Estimates (no source gives them)

- The size of the shrine and of the house, the storey heights, the stone step and the place of the house (north of the shrine).

## Not built

- The black stone image of Mahankal and its carved frame: the kit has no figure. The arched brick bays stand for the shrine wall.
- The canopy over the image, the tree over the site, the offerings and the flags.

## Check

```
bun run pipeline validate x20_y20
bun run pipeline validate --heroes mahankal
```
