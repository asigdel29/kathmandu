# x33_y13 - Chaukote tol

- The partition names the tile after the neighbourhood "chaukote tol" (written in lower case on the map). Its place point is 970 m north of the centre, 525 m past the north edge.
- The nearest place point is the locality Nyabu, 454 m east of the centre and 34 m past the east edge.
- Overpass puts the whole tile in Changunarayan Municipality, Bhaktapur. The centre and the north-east corner are in ward 8, the north-west corner in ward 7 and the south corners in ward 9.
- This is flat ground with brick kilns. The data has five kiln sites tagged `man_made=kiln`, from 104 m² to 2,203 m².
- The data has 31 buildings of 33 m² to 440 m²; 23 of them stand in the north-west quarter. The ground varies only 51 m, from 1,326.2 m to 1,377.0 m.
- Sensory detail: the secondary road w335645328 crosses the tile for 873 m. The live map names it F98 and tags it 4 m wide with no sidewalk.

Data notes: the zone stays `suburb` with the default storeys. All 31 footprints are `building=yes` with no level or roof tag, so no building gets an override. No footprint is removed: the check finds no removal candidate. No footprint stands inside a kiln site. Three taxi spawns stand on F98; the starter walker spawns are kept, each more than 60 m from a taxi spawn. The data has no place of worship and no stupa, so there are no shrines and no prayer flags.

## POIs

- w335645328 - F98 - secondary road from the west edge at (0, 600) to the east edge at (800, 427)
- a585038186 - Yatu Mahadev Fix Chimney Bhatta - brick kiln, 2,203 m² around (544, 295)
- a585024030 - Mahamanjushree Itta Bhatta Udhyog - brick kiln, 1,878 m² around (71, 370)
- a395792150 - Brammayadi Mata Chimney Bhatta - brick kiln, 911 m² around (307, 776)
- a684124768 - building - the largest footprint, 440 m² at (449, 487)

## Mission hooks

- Brick run: drive F98 from the east edge at (800, 427) at 1,352 m to the west edge at (0, 600), 14 m lower.
- Kiln delivery: take the service road w172698497 from (241, 581) to the Brammayadi kiln at (307, 776), a climb of 20 m.
- Field lane: walk the road w1583833544 from (304, 564) to (639, 621); it ends 14 m higher.
