# x21_y15 — गैरी गाउँ (Gairi Gaun)

- The mapped ground in this tile is Pepsicola (Purano Sinamangal), a residential and commercial area in east Kathmandu, south-east of Tribhuvan International Airport and bordered by the Manohara river to the south-east. The locality is named after the soft-drink bottling plant that stands in the south-west corner of the tile.
- About 1,900 footprints are mapped, mostly multi-storey RCC houses packed along narrow lanes. The default is four storeys, with water tanks and rebar on the flat roofs.
- A belt of schools and colleges runs through the middle of the tile (24 school and 4 college footprints), among them Bal Batika, Pritima English Secondary School and Kids International Academy.
- The bottling plant is a cluster of fifteen mapped buildings; its two largest (about 6,700 m² and 1,550 m²) are drawn as two-storey tin sheds, like the rest of the plant. A 14 m primary road cuts the south-west corner, and a secondary road runs from the south-west corner to the east edge of the tile.
- Open ground: the Pepsicola football ground (dirt pitch) near the middle of the tile, the Suryamukhi garden in the east, and a small riverside park at the south-east corner.
- The edge of the airport land use reaches into the north-west corner, which is why the default zone guess was airport. On the ground the tile is a residential quarter, so the zone is set to suburb.
- Sensory detail: aircraft passing low on approach over the rooftops, school bells, scooter horns in the lanes.

Data notes: four small footprints (24–102 m²) lie more than half inside a road corridor and are removed. Colleges are tagged `building=college`, which the default style picker does not know, so they are set to the institutional style by id. The footprints of private houses that carry a person's name in the source data are left unnamed.

## POIs

- n4730046289 — गणेश मन्दिर (Ganesh Mandir) — Hindu temple at the west edge of the tile; shrine prop beside it, set back from the primary road
- a441405474 — Bal Batika — three-storey school in the north-east
- a441405492 — Pritima English Secondary School — four-storey school in the middle of the tile
- a450832942 — Kids International Academy — three-storey school in the south
- a441405486 — Greenwich Academy — small college building in the west
- a586545606 — GunGun Bazzar — convenience shop beside the central lane
- a586545168 — Prashant Foodland — restaurant in the south of the tile
- a950944422 — Big Mart — commercial building in the north-east
- a683064728 — largest bottling-plant building, south-west corner

## Mission hooks

- Taxi fare from the primary road kerb at (66, 761) to the Pepsicola football ground at (444, 407) along the secondary road.
- Delivery: crates from the bottling plant sheds at (192, 730) to GunGun Bazzar at (445, 343) before the schools open.
- Photo: the Ganesh Mandir shrine at (16, 696), then the Suryamukhi garden at (661, 547).
