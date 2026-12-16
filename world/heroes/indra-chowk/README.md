# Indra Chowk: the Akash Bhairav temple

Tier B landmark on tile `x14_y17`. `paper.json` builds the temple house on the west side of Indra Chowk from the landmark kit. There is no model file.

## What the recipe builds

- **Temple house**: a `pagoda` on a long plan, 16.8 m by 5.9 m, with 3 storeys, brick walls and kraft tile roofs.
- **Front**: the long east side. It faces the square, 113 degrees clockwise from north.
- **Guardians**: one pair of lion cards at the north end of the front, where the door is.
- **Site**: a printed `page` of paving, 5 m deep, in front of the house.

## How the three tiers stand for the real front

The reference photo shows one large tile roof and a small canopy above the shops. The kit gives one roof to each storey. The recipe uses the three roofs in this way:

1. The lowest roof is the tile canopy above the shops.
2. The middle roof is the ledge of the balcony on the first floor, where the shrine is.
3. The top roof is the main roof.

## Figures and their sources

| Figure | Value | Source |
|---|---|---|
| Storeys | 3 | Nepal Tourism Board; the conservation study |
| Roofs | Tile | Nepal Tourism Board; Nepali Times |
| Ground floor | A row of shops | Nepali Times |
| Shrine | First floor, behind the balcony windows | Nepali Times; Lonely Planet |
| Side of the square | West | Lonely Planet |
| Door | Right-hand side of the front, between two brass lions | Lonely Planet |
| Balcony lions | 4, in metal, above the street | Lonely Planet; Nepali Times |
| Plan | 16.8 m by 5.9 m, long axis 23 degrees east of north | OpenStreetMap outline |

The sources do not agree on the storeys. The Nepal Tourism Board and the conservation study give three. Nepali Times gives two. The recipe uses three.

The sources do not give the height. The recipe builds 10.7 m with the finial: three storeys of 2.3 m, each with its roof. This value is an estimate from the reference photo.

## Limits of the kit

- The four lions of the balcony are not built. The kit puts lion cards on the ground only.
- The blue face of Bhairab is not printed. The kit prints carved windows; the first floor carries the blue accent.
- The top storey prints as brick. The real top storey is dark carved timber.
- The kit prints a door in the middle of the front. The real door is at the right-hand end, where the lion cards stand.

## Layout

The anchor is the centroid of the OpenStreetMap outline of the temple. The footprint is that outline and the strip of paving in front. The tile build removes the OpenStreetMap building under it.

## Check

```
bun run pipeline validate x14_y17
bun run pipeline validate --heroes indra-chowk
```
