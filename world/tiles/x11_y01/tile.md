# x11_y01 - दनुवारगाउँ (Danuwargau)

- The tile takes the name of the hamlet दनुवारगाउँ (Danuwargau). Its place point is outside, 602 m east of the centre and 201 m past the edge.
- The centre and both east corners are in Godawari ward 8, Lalitpur District. Both west corners are in Dakshinkali Municipality ward 8, Kathmandu District.
- The ground runs from 1,206.2 m near (70, 390) to 1,341 m near (800, 590). The centre is at 1,246.5 m.
- The data has 118 buildings of 10 m² to 403 m². Only 6 of them are in the south-west quarter.
- Vehicle roads total 1,907 m, and unclassified road is the largest vehicle class, 1,111 m. Tracks are counted separately and total 1,656 m. The one named way is the path Nangra Bridge, 93 m long.
- Sensory detail: a river is mapped in the tile, and the ground stands 134.8 m higher at its top than at its lowest point.

Data notes: the zone is `hills`, not `suburb`, because the tile is sparse and has 134.8 m of relief. The live map school point Chandi Devi Primary School at (479, 234) falls in footprint a683004770, so that block is `institutional`. Its point has a levels value of 5, which is not on the footprint, so the storeys stay at the default. No footprint is removed. The starter spawns are kept. The data has no shrine point and no stupa, so there are no shrines and no prayer flags.

## POIs

- w590331933 - tertiary road - 475 m from (797, 524) down to (455, 228)
- w342750056 - track - 690 m from (455, 228) to (399, 713)
- a998480030 - drinking water storage tank - at (674, 484)
- a683004442 - building - the largest footprint, 403 m² at (699, 420)
- a24920123 - river - water area that the data gives across the tile

## Mission hooks

- Water round: start at the storage tank (674, 484) and deliver to the school block at (479, 234), 16 m lower.
- Long track: follow w342750056 from (455, 228) at 1,281 m to (399, 713) at 1,224 m.
- Road run: drive the tertiary road from (797, 524) at 1,329 m down to (455, 228) at 1,281 m.
