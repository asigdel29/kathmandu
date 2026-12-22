# x24_y18 - Mulpani

- A reverse geocode puts the tile in Kageshwori Manohara Municipality. The centre and the two east corners are in ward 6, Mulpani.
- The two west corners are in ward 7. The geocode of the centre returns the place Green Hill City.
- The Mulpani suburb node is outside the tile, 763 m south-east of the centre and 230 m past the edge, in x25_y17.
- The partition name Namuna Chok (नमुनाचोक) is a tole 380 m north of the north edge. Baba Chok is 76 m east of the east edge.
- The data has 930 buildings, and 314 of them are in the north-west quarter. Residential roads add up to 15,224 m.
- Sensory detail: the land rises 57 m, from 1,317.3 m at the north-west corner to 1,374.6 m at the south-west corner.

Data notes: the zone stays `suburb` with the default storeys. The monastery footprint has no name in the data or on the live map; it gets `temple_brick`. The data has no shop, so this folder adds no signs or awnings. The taxi spawns stand on the primary road in the north-east and on the tertiary road in the north. The tile has no stupa, so it has no prayer flags.

## POIs

- a1117478852 - monastery - the only building with an amenity tag, 70 m², at (172, 291)
- a2823637542 - largest footprint - 1,161 m², on the north edge at (643, 5)
- w172673099 - unnamed primary road - 289 m, from the north edge at (678, 0) to the east edge at (800, 253)
- w1181299137 - Jagat Marg - residential street of 517 m in four ways; one way runs from (8, 458) to (253, 287)
- w1184379042 - Chakhandol Marg - residential street of 270 m, from (172, 511) to (376, 649)
- w1183841823 - Mulpani Adhikari Tol - residential street of 215 m, from (390, 653) to the south edge at (397, 800)
- a2303316774 - wood - the larger of two wood areas, 11,139 m², at (169, 600)

## Mission hooks

- Taxi fare: pick up a passenger on the primary road at (689, 26). Drop them at the monastery at (172, 291).
- Delivery: carry a parcel along Jagat Marg from (8, 458) to (253, 287).
- Walk: start on Chakhandol Marg at (172, 511) and walk to Mulpani Adhikari Tol at (397, 800).
