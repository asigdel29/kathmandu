# x22_y08 - लुभू (Lubhu)

- The partition names the tile लुभू (Lubhu). The Lubhu suburb point is inside it, 254 m north-west of the centre, at (301, 166).
- A reverse geocode puts the centre and all four corners in Mahalaxmi Municipality, ward 8, in Lalitpur.
- The Gwarko-Lamatar road (ग्वार्को-लामाटार सडक) is a secondary road of 757 m in three ways. It runs from the north edge at (169, 0) to the east edge at (800, 280).
- The data has 725 buildings and 8,379 m of vehicle road. The north half holds 636 of the buildings.
- School grounds on the live map hold Shri Mahalaxmi Higher Secondary School, Future Star Academy and Shree Lubhu Secondary School.
- Sensory detail: Lubhu Bus Park lies on the main road at (483, 251), beside banks, pharmacies and a bakery on the live map.

Data notes: the zone stays `suburb` with the default storeys. The 11 school blocks keep `institutional` and the storeys of their tags. The seven blocks tagged `roof:shape=gabled` get a pitched roof, and one block in each school ground gets its name. Lubhoo Health Post gets `institutional`. The footprint tagged as the Mahalaxmi Mandir gets `temple_brick`. Two footprints of 4.5 m² and 4.3 m² are removed, because they are under 6 m². The Bhagwati Mandir and Gaureteswor Mandir points have no footprint, so each has a shrine. The Mahalaxmi temple point at (437, 165) lies inside a building, so it gets no shrine. Two taxi spawns stand on the secondary road and one on Lubhu Jyagata Road. The default props put signs and awnings along the main road. The data has no stupa, so there are no prayer flags.

## POIs

- w341675301 - ग्वार्को-लामाटार सडक (Gwarko-Lamatar road) - secondary road of 352 m from (206, 21) to (485, 232)
- w233078207 - ग्वार्को-लामाटार सडक (Gwarko-Lamatar road) - secondary road of 363 m from (485, 232) to the east edge at (800, 280)
- w247470061 - Lubhu Jyagata Road - unclassified road of 289 m from (568, 284) to (409, 506)
- n1380083895 - Lubhu Bus Station - bus station point at (484, 244)
- a412159076 - Shri Mahalaxmi Higher Secondary School - two-storey gabled school block of 284 m² at (514, 321); the name is from the live map
- a449472878 - Shree Lubhu Secondary School - three-storey school block of 251 m² at (244, 287); the name is from the live map
- a634279668 - Lubhoo Health Post - health post of 451 m² at (433, 113)
- a686306596 - Mahalaxmi Mandir - temple building of 351 m² at (372, 152)
- n4340567390 - भगवती मन्दिर (Bhagwati Mandir) - Hindu temple point at (413, 144), with a shrine
- n9532197683 - Gaureteswor Mandir - Hindu temple point at (509, 290), with a shrine

## Mission hooks

- Bus run: drive the Gwarko-Lamatar road from the north edge at (169, 0) to Lubhu Bus Park at (483, 251).
- Puja run: walk from the Bhagwati Mandir shrine at (413, 144) to the Gaureteswor Mandir shrine at (509, 290).
- Clinic visit: walk from Shree Lubhu Secondary School at (244, 287) to Lubhoo Health Post at (433, 113).
