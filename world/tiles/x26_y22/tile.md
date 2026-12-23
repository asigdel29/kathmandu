# x26_y22 - नयाँपाटी (Nayapati)

- The partition names the tile नयाँपाटी (Nayapati). That suburb point is 534 m north-east of the centre, 61 m past the edge.
- The centre and the NE and SE corners are in Gokarneshwar Municipality, ward 2. The two west corners are in ward 4.
- The road जोरपाटी-सुन्दरीजल रोड is a secondary road of 797 m. It runs from (97, 524) to (800, 148).
- The data has 332 buildings and 7,336 m of vehicle road. The north-east quarter holds 134 of the buildings.
- The data has 13 school blocks. The live map has three school points, among them Gokarna Secondary School and Himshrinkhala Academy.
- Sensory detail: four industrial sheds stand together around (412, 320), the largest 479 m², 22 m from the main road.

Data notes: the zone stays `suburb` with the default storeys. The 13 school blocks get `institutional`, their tagged storeys and roof shape. The blocks 11 m and 20 m from two school points get those names. No block gets the name of the third point, which is more than 40 m away. The four industrial sheds get `tin_shed`. Ram Krishna Mandir gets `temple_brick`; its point lies inside the building, so it gets no shrine. Some footprints with up to 38% on a road stay. Removed as slivers under 6 m²: a686506072. Removed because a road centreline crosses them: a682220444. The live map gives no covered, tunnel or bridge tag for these roads.

## POIs

- w32134617 - जोरपाटी-सुन्दरीजल रोड - secondary road of 797 m from (97, 524) to the east edge at (800, 148)
- w119900892 - tertiary road - 290 m from the north edge at (482, 0) to (618, 244)
- a582364102 - Ram Krishna Mandir - two-storey temple building of 357 m² at (165, 376)
- a445721612 - Gokarna Secondary School - two-storey gabled block at (39, 590); the name is from the live map
- a445735232 - Himshrinkhala Academy - school block of 179 m² at (622, 166); the name is from the live map
- a681320720 - building - the largest footprint, 677 m² at (59, 679)

## Mission hooks

- School run: drive from Gokarna Secondary School at (39, 590) to Himshrinkhala Academy at (622, 166).
- Puja walk: go from the main road at (225, 458) up 2 m to Ram Krishna Mandir at (165, 376).
- Delivery: carry a crate from the sheds at (412, 320) to the school block at (332, 29).
