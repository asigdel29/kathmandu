# x24_y16 - Tigani

- The tile spans two municipalities. The centre and the north-west corner are in Kageshwori Manohara ward 7, and the south-west corner is in ward 9.
- The north-east and south-east corners are in Madhyapur Thimi Municipality ward 8. The geocode of both corners returns the Bode- Jorpati road.
- The tile is named for Tigani (तिगानि), a locality node at (686, 731). The partition name Dhungedhara is a tole 393 m south of the tile edge.
- A river polygon of 62,366 m2 fills the centre. The live map names the river Manohara Nadi (way 1181523800). Three farmland plots, 57,067 m2 in total, lie east of it.
- The data has 119 buildings; 69 of them are within 100 m of the west edge. The 6 m secondary road crosses the north-west corner for 409 m.
- Sensory detail: the land falls 30 m, from 1,338.7 m at the north-west corner to 1,308.7 m on the south edge at (175, 800).

Data notes: the zone stays `suburb` with the default storeys. The two mapped greenhouses at (669, 708) and (664, 726) are tin sheds. No footprint meets a removal rule. The temple point has no footprint and gets a shrine. The Bode- Jorpati primary road clips the east edge for 47 m; one taxi spawn stands on it. The check warns on two cited ids: the Tigani node is a place label, and the shop is on the live map only.

## POIs

- n13539422102 - Temple/Public Park - Hindu place of worship point with a shrine, at (62, 26)
- n2251951716 - Tigani (तिगानि) - locality node near the greenhouses, from the places input and the live map, at (686, 731)
- a472315566 - river polygon - 62,366 m2 of river water in the centre of the tile, at (495, 517)
- a686840460 - largest footprint - 1,161 m2, at (655, 52)
- w206849499 - Shital Marg - residential lane from the west edge, 95 m, ending at (81, 402)
- w1183852218 - Bista Gau Marg - residential lane of 85 m, from (90, 442) to (66, 497)
- n13539442701 - Kirana Pasal (local shop) - convenience shop from the live map, not in the snapshot, at (34, 429)

## Mission hooks

- Taxi fare: pick up a passenger on the secondary road at (95, 134). Drop them at the temple shrine at (62, 26).
- Delivery: carry a parcel from the end of Shital Marg at (81, 402) to the houses on Bista Gau Marg at (66, 497).
- Walk: start on the footway at (65, 750) and follow the west edge north to Shital Marg at (44, 378).
