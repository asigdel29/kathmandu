# x20_y08 - अर्पाच (Orpach)

- The tile takes the name of Orpach (अर्पाच), a hamlet point inside it at (683, 273). A reverse geocode of the centre also returns Orpach. The partition name, Siddhipur, is a suburb point 265 m past the north edge, in x20_y09.
- A reverse geocode puts the centre and all four corners in Mahalaxmi Municipality ward 6, Lalitpur district.
- The data has 229 buildings and 3,465 m of vehicle road. The north half holds 179 of the buildings.
- One farmland polygon covers 608,884 m² of the tile, without its holes. The houses stand in clusters inside it.
- An unclassified road of 939 m runs from (779, 44) near the north-east corner to the south edge at (637, 800).
- Sensory detail: the land is almost flat. It falls only 36 m, from 1,348 m at (25, 575) to 1,313 m on the east edge.

Data notes: the zone stays `suburb` with the default storeys. No footprint has a `roof:shape` tag, so no roof is pitched. The removal candidate a2845526556 at (32, 207) stays: the residential way w1138587573 that crosses it has `layer=-1` on the live map. The three taxi spawns stand on the 939 m unclassified road. The live map has one shop, Rudra Mobile Care at (778, 47), beside the tertiary road; the default props already put signs there. The live map has a church point, Shanti Jeewan Church at (615, 422), with no footprint. It gets no shrine, because a shrine is a Hindu or Buddhist prop.

## POIs

- w207911065 - unclassified road - the longest road, 939 m from (779, 44) to the south edge at (637, 800)
- w154116161 - Siddhipur Thaiba Road - unclassified road, 186 m from the north edge at (65, 0) to the west edge at (0, 170)
- w207910629 - भुद्ध मार्ग - tertiary road of 86 m across the north-east corner; the data has no Latin name for it
- a688355950 - water plant building - the live map puts Shiddhipur Drinking Water Reserve & Filtration Plant in it, at (51, 579)
- a683187290 - building - the largest footprint, 339 m² at (510, 127)
- a705380138 - farmland - 608,884 m² over most of the tile

## Mission hooks

- Water run: carry jars from the water plant at (51, 579) along the footway to the road at (319, 379).
- Taxi shift: drive the unclassified road from (779, 44) to the south edge at (637, 800).
- Field walk: walk the footway from (564, 263) west to (348, 325) between the fields.
