# x22_y15 — मगर गाउ (Magar Gaun)

- Magar Gaun is a suburb of Madhyapur Thimi on the east side of the valley, near Sano Thimi, at about 1,320 m. The Manohara river crosses the tile from south-west to north-east as a wide green band.
- The north-west quarter is dominated by the Sun City apartment township: five 17-storey towers (OSM names three of them Block H, I and J) standing over a grid of three- to four-storey RCC houses. The township was built by Shangrila Housing, and a Ganesh temple is mapped inside it.
- Streets are narrow residential lanes, almost all unnamed in the data. One secondary road (7 m wide) runs from the west edge to the top of the tile and carries the shops.
- Across the river to the south the pattern changes to sparse detached houses on wide streets, a few larger sheds and open ground, with the Manohara Riverside Park along the bank.
- Small schools, kindergartens and a polyclinic are scattered through the lanes; most are one to five storeys of plain RCC with flat roofs.

Data notes: the zone stays `suburb` and the default is raised to four storeys to match the visible density. The five towers are pinned at 17 storeys in `rcc_plaster_white`. Schools and kindergartens are `institutional`, the two Ganesh temples are `temple_brick` with pitched roofs, and the trading office at the west edge is `commercial_glass`. Three footprints are removed: a duplicate of the trading office, a zero-area footprint and a one-square-metre footprint. Signs and awnings stand on the facades along the secondary road and the 6 m tertiary road; taxis start on the secondary road and walkers on the long footway and the pedestrian lane in the west.

## POIs

- a1587856672 — Ganesh Temple — Hindu temple inside Sun City, mapped as an apartment footprint, drawn as a two-storey brick temple
- a1587856674 — Ganesh — small Hindu temple south of the towers, drawn as a two-storey brick temple

## Mission hooks

- Taxi fare picked up on the secondary road (x 237, z 173) and dropped at the Sun City towers (x 271, z 269).
- Photo: Blocks H, I and J side by side (x 296, z 290), then the Ganesh Temple (x 342, z 292).
- Delivery run on foot from the west end of the long footway (x 26, z 744) to the Ganesh temple (x 300, z 441).
