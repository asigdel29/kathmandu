# x15_y21 — दिपज्योति (Dipjyoti)

- The tile covers a block of north Kathmandu around Samakhusi and the Town Planning streets, where Tokha Road leaves the Ring Road towards Tokha. It is a dense residential and school district; Samakhusi Marg runs south from here into the Samakhusi tile (x15_y20).
- About 2,200 footprints are mapped, nearly all multi-storey RCC houses on a regular grid of 4–9 m lanes in the south and a looser mesh of lanes in the north.
- The Ring Road (mapped as trunk, 14–16 m wide) crosses the tile from west to east at about z = 420–445. Samakhusi Marg (7 m, secondary) runs south from the Ring Road through the Town Planning blocks and carries the banks, hardware shop, cafes and the vegetable market, so it is the street with signs and awnings. Taxis start on both roads.
- Tokha Road (8 m, secondary) climbs diagonally north-east towards the tile edge at (800, 84). Schools and colleges are everywhere: more than fifty footprints are tagged school, kindergarten or college, among them Gyan Sanskar International School on Tokha Road, Lincoln College and Takshashila Academy. Expect foot traffic at school hours.
- Hospitals and clinics line the Ring Road corridor (All Nepal Hospital, Vinayak Hospital, Marie Stopes Nepal).
- Sensory detail: school bells, shutters rattling up on Samakhusi Marg, and two-wheelers cutting through the lanes.

Data notes: three footprints under 8 m² are removed as slivers. Default storeys are raised to four to match the RCC infill. Footprints tagged college, kindergarten and clinic are styled by id as institutional buildings, since the default picker does not map those tags. The church footprint carries no tags and the church POI is tagged `religion=hindu`, so the footprint is styled by id as a gabled institutional building and no shrine prop is placed there. The two All Nepal Hospital POIs in the north-east sit about 160 m from the hospital building on the Ring Road; they are left as mapped.

## POIs

- n1982425176 — नेपाल इमानुएल चर्च (Nepal Emmanuel Church) — church in the south-west; footprint a394297176 styled as a gabled institutional building
- n3766695312 — गणेशस्थान (Ganeshsthan) — small Hindu shrine beside a lane in the north-east, no footprint; shrine prop nearby at (598, 283)
- n5358434921 — बिनायक अस्पताल (Vinayak Hospital) — hospital just north of the Ring Road in the west; footprint a1005459354 styled as an institutional building
- n5433504539 — शिव मन्दिर (Shiva Mandir) — temple point that lies on the service lane north of the Ring Road in the west; shrine prop on the kerb beside it
- n5961692317 — मरिई स्टोप्स नेपाल (Marie Stopes Nepal) — clinic point beside the Ring Road; footprint a394280750 is untagged, so no change
- n9528649020 — All Nepal Hospital — hospital point inside a footprint in the north-east; the named hospital footprint a442590544, just south of the Ring Road, is styled as a six-storey institutional building
- n10007887784 — अल नेपाल अस्पताल (All Nepal Hospital) — Nepali-name duplicate of the point above
- n10036515846 — Miteri Yatayat — bus-station point at the west edge, north of the Ring Road; no matching footprint (the footprint under it is a 0.5 m² sliver and is removed)

## Mission hooks

- Taxi fare from the Ring Road at (428, 419) west to Vinayak Hospital at (134, 413), then on to the Miteri Yatayat bus point at (6, 407).
- Delivery: a crate from Namuna Tarkari Bazar at (320, 519) on Samakhusi Marg to the Ganeshsthan at (595, 282) before the schools open.
- Photo: the Shiva Mandir shrine at (72, 414), then Lincoln College at (554, 609).
