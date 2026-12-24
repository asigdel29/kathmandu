# x19_y16 — सिनामंगल (Sinamangal)

- Sinamangal is a dense residential and institutional neighbourhood in east Kathmandu, bordering Baneshwor and Gaucharan; Tribhuvan International Airport lies in the Sinamangal area, which is why the default zone guess was `airport`. The buildings in this tile are not airport buildings: they are packed three- to five-storey RCC blocks, so the zone is set to `suburb` with four storeys as the default.
- Sinamangal Marg, a nine-metre secondary road, runs from the east edge (800, 736) north-west across the Bagmati bridge (`सिनामंगल पुल`, around (240–306, 390–414)) and out the west edge near (0, 312). Ward 34 of the municipality has its office beside it at the west edge.
- The Bagmati river curves through the middle of the tile, and a mapped football pitch, Bhimsengola Chaur, sits on its west bank at (157–208, 454–477).
- A cluster of clinics, polyclinics and hospitals (Nobel Hospital, MV Polyclinic, City Top Polyclinic, PK Diagnostic Center) crowds the lanes around (370–490, 420–560), and schools and colleges are scattered through the rest of the tile; these are drawn as `institutional` and `commercial_glass` blocks with their mapped levels.
- Small Hindu shrines stand in the lanes on the west side (Pipal Dev, Nag Devata, Bhimsen Gola) and a Panchakumari shrine on the east side.

Data notes: three footprints drawn across Aakriti Road (`a1828642926`, `a1828642928`, `a1828771904`) are removed. Signs and awnings are added along the Sinamangal Marg facades; shrines stand at the four worship POIs that have no footprint, nudged a few metres off the footpath; the Kala Nageshwor building is a pitched-roof brick temple.

## POIs

- n2160826531 — पिपल देव (Pipal Dev) — Hindu shrine at a footpath on the west side, drawn as a shrine prop
- n5479588213 — नाग देवता (Nag Devata) — Hindu shrine a few metres from Pipal Dev, drawn as a shrine prop
- n2161030145 — भीमसेन गोला (Bhimsen Gola) — Hindu shrine beside Sinamangal Marg at the west edge, drawn as a shrine prop nearby at (44, 353)
- n5921925037 — Panchakumari Mandir — Hindu shrine in the east, drawn as a shrine prop
- n10214617417 — जिल्ला आयुर्वेद स्वास्थ्य केन्द्र (District Ayurveda Health Centre) — health centre in the middle of the tile, not rendered separately
- a423795026 — Natural Health Hospital — three-storey hospital at the south-west, `institutional`
- a2360228990 — Kala Nageshwor — small Hindu temple building, `temple_brick` with a pitched roof

## Mission hooks

- Taxi fare picked up on Sinamangal Marg at the east edge (x 724, z 688) and dropped at the hospital cluster around Nobel Hospital (x 396, z 487).
- Photo run: Pipal Dev (x 135, z 293), Nag Devata (x 125, z 314), then Bhimsen Gola (x 47, z 350).
- Delivery on foot from the Panchakumari shrine (x 721, z 406) west along Sinamangal Marg to the Natural Health Hospital (x 141, z 756).
