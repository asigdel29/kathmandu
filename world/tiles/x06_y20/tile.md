# x06_y20 - रामकोट (Ramkot)

- A reverse geocode puts the centre and three corners in Nagarjun Municipality ward 8. The south-east corner is in ward 6.
- The tile takes the partition name. The Ramkot tole point is 1,223 m south-east of the centre, in x07_y19.
- A secondary road runs 860 m from the south edge at (696, 800) to the west edge at (0, 402). On the live map it is NH21 with 2 lanes.
- The live map has Nabin Jyoti English Boarding School at about (247, 546). Its three school blocks have flat roofs and 1 or 2 storeys.
- The data has 290 buildings, 3,057 m of vehicle road and 2,747 m of paths. A forest of 18,455 m² covers the south-west at (87, 664).
- The built terrain rises from 1,375 m to 1,486 m. Both north corners are about 56 m above the south-east corner.

Data notes: the zone stays `suburb` with the default storeys. The three school blocks are `institutional`; their levels and flat roofs come from the `building:levels` and `roof:shape` tags. No footprint is removed: none is under 6 m² or across a road. The signs and awnings stand on NH21. The data has no worship point and no stupa, so the tile has no shrine and no prayer flags.

## POIs

- a446979124 - Nabin Jyoti English Boarding School - school block of 91 m² at (237, 532); the name is from the school area on the live map
- w27705824 - NH21 - secondary road of 860 m from (696, 800) to (0, 402); the ref is on the live map
- w153233449 - unclassified lane of 592 m from NH21 at (144, 480) to the north edge at (96, 0)
- a682113260 - building - the largest footprint of the tile, 416 m² at (389, 639)
- a685038836 - forest - forest area of 18,455 m² at (87, 664)

## Mission hooks

- Taxi fare: drive a passenger on NH21 from the south edge at (696, 800) to the lane junction at (144, 480).
- School run: walk a pupil from the largest building at (389, 639) to Nabin Jyoti English Boarding School at (237, 532).
- Hill delivery: drive the lane from (144, 480) up to the north edge at (96, 0).
