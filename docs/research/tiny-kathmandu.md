# Reference study: Tiny Kathmandu (tinyktm.bimsina.dev)

Read-only study of a shipped browser Kathmandu, done 2026-11-28 from its public bundle, data manifest and a live
session. Its code carries no open licence: nothing here is copied; we adapt the design and use the same open data
sources with our own implementation and attribution.

## What it is
- three.js 0.187 on WebGL 2, one 1.4 MB bundle, three web workers (buildings, ground, loading). No GLB models at
  all: aircraft, vehicles, landmarks and people are built in code from primitives (loft, box, cylinder, plan,
  side, beam, text) with vertex colours and a small material palette. Shaders are standard materials with
  `onBeforeCompile` injections (47 of them): painted ground classes, window grids, sill shadows, haze by camera
  elevation, sign tints.
- Data: OSM + Overture Maps buildings + Google Open Buildings (temporal) merged and graded; Mapzen/AWS terrain
  tiles; Open-Meteo weather and air quality; adsb.lol / adsb.fi / OpenSky for live aircraft; adsbdb for routes.
  Manifest stats: 789,233 buildings (18,585 real height, 23,418 historic core, 523 measured tall, 295,908
  detected, 41,061 infill), 86,480 roads, 36,110 shop boards, 4,000 places, 44 transit routes, 477 stops, 42
  landmarks, 3 paragliding launches, 45 MB of data in 2,613 gzip chunks of 500 m (Int16 quantised), three terrain
  grids (city 16 m, valley 60 m, far 250 m out to 90 km with a skyline and named peaks).
- Modes: Walk, Drive (taxi, scooter, motorbike, Sajha bus, microbus, Safa tempo, Bolero, police jeep, local bus,
  electric bus, delivery scooter, truck, tractor, rickshaw), Sail (dunga), Fly (helicopter, turboprop, airliner,
  paraglider with thermals and ridge lift, balloon, pigeon). Activities: free drive, bus route, taxi fares with a
  meter and a haggling line, momo delivery, ride share. A 0/42 landmark tour with prev/pause/next, Photo mode,
  place search, EN / नेपाली with Devanagari digits, copy-link URL state, Zen and Chaos modes (Chaos adds
  weapons: fists, gun, rocket, airstrike, bomb), a city-sound toggle, a layers panel, live clock with "Play day",
  weather presets (Clear, Overcast, Rain, Mist, "Preview clear air") and live weather with haze from pm2.5.
- Live aircraft: `/api/flights` proxy, adaptive poll cadence (8 / 20 / 45 s, back-off to 120 s), dead reckoning
  between fixes with a 4 s blend, type classification by ICAO code, wingspan scale by type, airline liveries by
  callsign prefix, arriving / departing / passing relative to KTM, paper-like tag sprites.

## The look (live session)
Warm ochre ground, terracotta and cream buildings with pitched red roofs in the cores, pastel RCC elsewhere,
painted windows and balconies, utility poles with wires, prayer flags on stupas, real shop names on boards, dense
to the hills, warm haze. Camera: a free orbit over the city plus chase/cockpit/orbit for vehicles. The frame reads
as a clean model city, not paper; our target stays the paper spec, which shares its palette family.

## What we take (cards F1-F8)
F1 merged and graded buildings; F2 real clock, live weather and air; F3 live aircraft at TIA; F4 taxi meter, momo
delivery, bus routes, ride share, rush hour by the clock; F5 the vehicle roster plus Sail and Fly; F6 42
landmarks, tour, Photo mode, search, copy link; F8 shop boards with real names, transit stops, place labels.
Not taken: weapons / Chaos mode (not this project's tone). Taken later (owner decision 2026-11-30, cards C1 and C2):
the free camera, and the sky and peaks at low tilt, drawn as paper (stepped card ranges, snow as white card, a
printed sky) instead of the reference's model-city look.

## Camera, walk and speed (live session 2026-11-30, Apple M6 Mac, real GPU)
- Link state: the URL hash is the camera, `#x,z,distance,tilt,heading` (example `#3876,-2140,345,20.0,73.5`: a point
  near Boudha, 345 m out, 20 deg down, heading 73.5). Opening a link restores the exact view.
- Map camera (default): left-drag or WASD pans, right-drag or Q/E turns, wheel or R/F zooms, PgUp/PgDn tilts, N faces
  north, Home goes back to the city, `/` searches, Esc closes. The tilt reaches low angles, so the skyline and the
  green rim show at the top of the frame.
- Walk: V ("hop out and walk") or the Walk button puts a walker at the view centre; a chase camera hangs above and
  behind, a round minimap (north up) sits top right, Exit returns to the map camera. Drive / Sail / Fly use the
  same chase family.
- Speed as measured: 9 MB over 35 requests and 35-60 s before the city drew (a loading diorama shows meanwhile);
  JS heap 250-280 MB; buildings near Boudha were still streaming at 65 s; the click on Walk blocked the page for
  more than 5 s.
- Our app at the same time (live build at #101): 2.4 MB by 11 s, JS heap 671-746 MB, 24 fps walking and 15 fps on
  the pause screen in a 756x413 window at DPR 1 (worst frames 67-150 ms). Bundle 5.4 MB raw / 2.0 MB gzip, of which
  the inlined rapier3d physics is the largest part, then three and zod; plus 5.6 MB of photo textures and 0.6 MB of
  GLBs that the paper spec forbids. Camera: the locked 46-degree follow camera.
