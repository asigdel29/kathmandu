# x02_y15 - थानकोट (Thankot)

- The tile takes the name of थानकोट (Thankot). That suburb point is outside the tile, 123 m past the edge.
- The centre is in Chandragiri Municipality ward 3, Kathmandu District. The south-east corner is in ward 4.
- The data has 581 buildings. Of these, 301 are in the north-east quarter and 48 are in the south-west quarter.
- The live map names "Safal dairy" (सफल डेरी) at (717, 111).
- Sensory detail: the ground rises from 1464.1 m at (800, 0) to 1670.9 m at (0, 800). A large wood covers much of the west.

Data notes: The default zone `hills` stays. The Safal dairy office gets `institutional`. Removed as slivers under 6 m²: a681061858, a2377550850. Removed because a road covers 40% or more of them: a683109004. The live map gives no covered, tunnel or bridge tag for these roads.

## POIs

- a683115522 - Safal dairy (सफल डेरी) - company office of 387 m² at (714, 123)
- a2144351798 - Building - the largest footprint, 1886 m² at (332, 98)
- w1188609364 - Unclassified road - 700 m from (107, 298) to (485, 404)
- a601858196 - Wood - from x 0 to 389 in the west of the tile
- a2557038018 - Industrial area - mapped industrial land on the north edge

## Mission hooks

- Hill descent: drive the unclassified road from (107, 298) at 1614 m down to (485, 404) at 1527 m.
- Dairy round: load at (717, 111) and drive to the building at (456, 701).
- Climb the residential road from (411, 535) at 1541 m to (275, 712) at 1572 m.
