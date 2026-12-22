# x04_y21 - Thulo khola

- The partition gives this tile no name, and no place point is inside it. The nearest is the tole Thulo khola, 693 m north of the centre and 257 m past the edge, in x04_y22.
- A reverse geocode puts the centre and the NE, SW and SE corners in Nagarjun Municipality, ward 8. The north-west corner is in Dhunibesi Municipality, ward 2, in Dhading district.
- The secondary road NH21 (ref from the live map) winds 1,044 m through the east half. It runs from (606, 0) to (800, 547).
- The data has 122 buildings and 4,269 m of vehicle road, of which 3,079 m are unclassified. The south-east quarter holds 51 of the buildings.
- Bhimdhunga Lower Secondary School has school grounds of 1,319 m² on the live map at (95, 557), with two school blocks.
- Sensory detail: the ground climbs 367 m, from 1,188 m on the west edge at (0, 313) to 1,554 m at (775, 150).

Data notes: the zone stays `suburb` with the default storeys. The two school blocks keep `institutional` and the storeys of their tags, and get a pitched roof from their `roof:shape=gabled` tag. No footprint is removed. The three starter taxi spawns already stand on NH21, so the props file is not changed. The data has no shop, place of worship or stupa, so there are no extra signs, shrines or prayer flags.

## POIs

- w332496088 - secondary road (NH21 on the live map) - 1,044 m from the north edge at (606, 0) to the east edge at (800, 547)
- w341912429 - unclassified road - the longest road, 1,049 m from (244, 571) to (584, 551)
- w1172934029 - unclassified road - 761 m from (638, 594) to (800, 722)
- a456343680 - Bhimdhunga secondary school - two-storey gabled school block of 132 m² at (97, 560)
- a2343061654 - building - the largest footprint, 218 m² at (119, 277)

## Mission hooks

- School bus: drive NH21 from the north edge at (606, 0) to (626, 390), then the long road west to the school at (97, 560).
- Taxi fare: drive the long unclassified road from (584, 551) to (244, 571).
- Walk: go from the school at (97, 560) north to the largest building at (119, 277).
