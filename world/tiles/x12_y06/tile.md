# x12_y06 - बुङ्गमती (Bungamati)

- The partition names the tile बुङ्गमती (Bungamati). The Bungamati place point is 1,226 m east of the centre, 812 m past the edge, in x14_y06.
- A reverse geocode puts the centre in Dakshinkali Municipality, ward 2, and the two west corners in ward 4. The two east corners are in Lalitpur Metropolitan City, ward 22.
- The Bagmati River crosses the east part of the tile. The data draws its water as an area of 33,387 m² around (634, 450).
- The data has 346 buildings and 2,183 m of vehicle road. The secondary road F22 (ref from the live map) runs 404 m near the west edge.
- Shri Khokana Jana Secondary School has school grounds on the live map around (381, 363), with three school blocks.
- Sensory detail: 55 greenhouses stand in rows between (501, 237) and (621, 315). The largest footprint is a greenhouse of 802 m² at (703, 160).

Data notes: the zone stays `suburb` with the default storeys. The 55 greenhouses get the `tin_shed` style and one storey, because the default gives them a house style. The three school blocks keep `institutional` and the storeys of their tags. The gabled block gets a pitched roof, and the largest block gets the school name from the live map. Three footprints of 5 m², 4.4 m² and 3.9 m² are removed, because they are under 6 m². One taxi spawn stands on F22 and two on the longest unclassified road. Neither the data nor the live map has a place of worship or a stupa here, so there are no shrines and no prayer flags.

## POIs

- w301887001 - secondary road (F22 on the live map) - 404 m near the west edge, from (0, 129) to (0, 428)
- w52983382 - unclassified road - the longest road, 885 m from (111, 52) to the south edge at (460, 800)
- a604985884 - Bagmati River - river water of 33,387 m² around (634, 450)
- a451310140 - Shri Khokana Jana Secondary School - three-storey school block of 221 m² at (388, 355); the name is from the live map
- a2528779534 - greenhouse - the largest footprint, 802 m² at (703, 160)
- a2103587778 - wood - 61,885 m² around (204, 265)

## Mission hooks

- School run: drive from F22 at (93, 315) to Shri Khokana Jana Secondary School at (381, 363).
- Market run: carry vegetables from the greenhouses at (540, 270) down the unclassified road to (460, 800).
- River walk: walk from the school at (381, 363) to the Bagmati at (634, 450).
