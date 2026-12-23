# x02_y07 - Indrasarowar

- The partition gives the tile no name, so it takes the name of its municipality.
- The centre and the four corners are in ward 5 of Indrasarowar Rural Municipality, Makwanpur District.
- The data has 98 buildings and 1974 m of vehicle road. A tertiary road of 862 m goes from (0, 781) to (127, 0).
- Sensory detail: the ground rises 369.3 m, from 1830.1 m at (0, 800) to 2199.4 m at (800, 760). A wood lies in the south and east, from x 205 and z 300.

Data notes: the zone stays `hills` with the default storeys. Removed because a road covers 40% or more of them: a683204716, a683344704. The live map gives no covered, tunnel or bridge tag for these roads. The other footprints are `building=yes` and get no override. The starter props stay.

## POIs

- w154116180 - tertiary road - 862 m from (0, 781) to (127, 0)
- w340920140 - track - 659 m from (653, 0) down to (372, 515)
- a688493824 - wood - between x 205 and the east edge, around (546, 577)
- a683284006 - building - the largest footprint, 132 m² at (14, 787)

## Mission hooks

- Transit: cross the tile on the tertiary road from (0, 781) to (127, 0).
- Load job: take track w954515834 from (349, 618) to (554, 445) and collect a load.
- Downhill: ride the track from (653, 0) to (372, 515).
