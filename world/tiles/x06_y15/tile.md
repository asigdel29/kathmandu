# x06_y15 - चन्द्रागिरी (Chandragiri)

- A reverse geocode puts the whole tile in Chandragiri Municipality. The centre and the north-east corner are in ward 12.
- The other corners are in three more wards: ward 1 at the north-west, ward 5 at the south-west and ward 11 at the south-east.
- The Chandragiri town node is in the tile at (358, 729). The south-west corner geocodes to Nepal Telecom on Tribhuvan Rajpath.
- Farmland polygons cover 352,078 m², which is 55% of the tile. The data has 679 buildings, with 8 school blocks and 1 health post.
- A tertiary road crosses the tile from the south edge at (389, 800) to the north edge at (457, 0).
- Sensory detail: the land rises 29 m, from 1,363.2 m at the north-east corner to 1,392.2 m at the south-west corner.

Data notes: the zone stays `suburb` with the default storeys. The school blocks, the health post and the 8 footprints in the earth station get `institutional`. The Ganesh Temple point has its own footprint, so it gets a temple style and no shrine. The data has no shop, so this folder adds no signs or awnings. The check warns on the Chandragiri id because it is a place label from the places input, not a feature.

## POIs

- n6646454828 - चन्द्रागिरी (Chandragiri) - town node from the places input, not in the features file, at (358, 729)
- a357571024 - Sagarmatha Satellite Earth Station (सगरमाथा भुउपग्रह केन्द्र) - commercial area of 8,282 m² with 8 footprints, at (53, 735)
- a2971368360 - earth station building - the largest footprint in the tile, 1,711 m², at (35, 719)
- a412967812 - Ganesh Temple - Hindu temple footprint of 20 m², at (772, 241)
- a412964380 - Mat Factory - commercial area of 5,471 m² with 5 footprints, at (626, 135)
- a412967772 - Pusmina Factory - named footprint of 302 m², at (733, 300)
- w206483903 - Kisipide to Gurjudhara - named tertiary road of 240 m in two ways, east from (578, 364) to (777, 371)

## Mission hooks

- Taxi fare: pick up a passenger on the tertiary road at (557, 440). Drop them at the Ganesh Temple at (772, 241).
- Delivery: carry a roll of mats from the Mat Factory at (626, 135) to the school blocks at (747, 379).
- Walk: start south of the earth station at (67, 775) and walk east to the town node at (358, 729).
