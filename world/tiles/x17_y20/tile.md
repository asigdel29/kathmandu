# x17_y20 — बालुवाटार (Baluwatar)

- Baluwatar is Kathmandu Metropolitan City Ward 4, a residential and administrative neighbourhood between Lazimpat, Gairidhara and Maharajgunj, on the west bank of the Bagmati. The Prime Minister's official residence is in the ward, along with several embassies, Nepal Rastra Bank and the country office of the International Organization for Migration, which OSM places on Bhakta Marg in the middle of this tile.
- The spine is Thirbam Sadak (थिरबम सडक), a primary road that runs from the north edge (x 119, z 0) down through the middle of the tile to the south edge (x 305, z 800). Retail units and a college cluster front it at the north end; the rest of the tile is a web of named lanes (Embassy Marg, Ichhunadi Marg, Lamtangin Marg, Pandol Marg) lined with three-storey RCC houses.
- Schools are everywhere: the OSM data lists Baluwatar School at (637, 566) with a row of single-storey school blocks beside it, more schools and colleges along Thirbam Sadak, and the Nepal Beijing Friendship Hospital at the north-west edge. They are drawn as `institutional`.
- Kalika Tower, mapped at nine storeys near the middle (x 265, z 412), is the tallest building on the tile; everything else is two to five storeys.
- Expect a quiet, leafy, well-kept feel compared with Thamel: high walls, gates, trees along the lanes and wires overhead.

Data notes: the zone stays `suburb` with the default at three storeys, which matches the mapped `building:levels`. Schools, colleges and the hospital are `institutional`; offices are `commercial_glass`; retail rows and apartment blocks are `rcc_plaster_white`; unfinished sites are `rcc_unfinished`; sheds and the rice mill are `tin_shed`. One 1 m² footprint that sits on a lane (a1815569708) is removed as a data error. Awnings and signs follow the buildings along Thirbam Sadak; two shrines stand at the Shiva temples that have no footprint of their own.

## POIs

- n2509326776 — टुसालेश्वर (Tusaleshwar) — small Hindu shrine at the north-east, drawn as a pitched brick temple on footprint a1293578816
- n4973727028 — शिव मन्दिर (Shiva Mandir) — roadside Shiva shrine beside Embassy Marg, drawn as a shrine prop
- n1886640827 — शिवपुरी मन्दिर (Shivapuri Mandir) — Hindu temple near the south edge, drawn as a shrine prop
- a432887416 — Nepal Beijing Friendship Hospital — three-storey hospital at the north-west edge, `institutional`

## Mission hooks

- Taxi fare picked up on Thirbam Sadak (x 128, z 56) and dropped at Kalika Tower (x 265, z 412).
- Photo: Tusaleshwar (x 610, z 50), then the Shivapuri Mandir near the south edge (x 303, z 750).
- Delivery on foot from Hygienic Bakers (x 345, z 233) to Baluwatar School (x 637, z 566).
