# x12_y08 - सानो खोकना (Sano Khokana)

- A reverse geocode puts the centre and all four corners in Lalitpur Metropolitan City ward 21, in Khokana. The centre and the north-east corner are in Sano Khokana.
- The place point सानो खोकना (Sano Khokana) is 376 m north-east of the centre, at (650, 119). The Khokana point is 968 m south-east of the centre, in x13_y07.
- The data has 228 buildings; 175 of them are in the north-east quarter. There are 1,619 m of vehicle road and 2,835 m of tracks.
- Six farmland areas cover 115,484 m². A pond of 2,823 m² lies at (22, 31), beside a meadow of 8,286 m².
- The built terrain rises from 1,260 m to 1,322 m. The north-east corner, near Sano Khokana, is 48 m above the north-west corner.

Data notes: the zone stays `suburb` with the default storeys. Eleven footprints under 6 m² are removed. The footprint a2144640358 at (763, 7) stays: the residential way w1354351386 crosses it, but the way has `layer=-1` on openstreetmap.org. The greenhouse at (253, 697) is a one-storey `tin_shed`. The commercial building at (431, 784) is `rcc_plaster_white`, so the check gives no `commercial_glass` warning. The signs and awnings stand on Sikali Marg, Taar Marga and the lanes of Sano Khokana. The data has no worship point and no stupa, so the tile has no shrine and no prayer flags.

## POIs

- w53097942 - सिकली मार्ग (Sikali Marg) - unclassified road of 492 m from (380, 384) to the north edge at (646, 0)
- w206801872 - तार मार्ग (Taar Marga) - unclassified road of 369 m from the east edge at (800, 464) to the south edge at (651, 800)
- w53097983 - Shikali Road (Dyo Lan) - track of 689 m from the south edge at (409, 800) to the west edge
- a488993096 - building - the largest footprint of the tile, 1,342 m² at (67, 614)
- a2528779182 - greenhouse - greenhouse of 533 m² at (253, 697)
- a25766493 - pond - water area of 2,823 m² at (22, 31)

## Mission hooks

- Taxi fare: drive a passenger on Sikali Marg from the north edge at (646, 0) to its south end at (380, 384).
- Seedling run: carry seedlings from the greenhouse at (253, 697) to Sano Khokana at (650, 119).
- Pond walk: walk from the south end of Sikali Marg at (380, 384) to the pond at (22, 31).
