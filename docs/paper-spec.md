# Kathmandu paper spec (the shared target for every paper card)

This is the `papercraft` skill's section-3 spec, filled for this project. Every worker on a `paper` card reads this
first, then the skill files the card names. The spec wins over the skill's example numbers; the skill's twelve laws
win over everything else. Change this file only through a reviewed PR that says why.

```text
BRIEF      Kathmandu Valley, Nepal, as a pop-up paper diorama you walk and drive through. Late autumn (post-Dashain,
           Tihar lights allowed at night), dry season, dusty warm haze, 1 game hour = 2 real minutes with day, golden
           hour, dusk and night. Mood: busy, warm, layered, handmade; calm motion. Scale: a real city (1,419 content
           tiles, ~45 x 34 km) streamed in tiles; the hero is 1.7 m tall in world units; the paper laws are stated
           against him (card thickness 1.5-3 % of 1.7 m = 2.5-5 cm; a crown leaf ~1/7 of a tree's width).
           Must-haves: Newari brick-and-timber facades with carved window motifs, tiered pagoda temples, the three
           Durbar Squares, Swayambhunath and Boudhanath stupas, Pashupatinath, Thamel's signage, Ring Road traffic
           (tempos, taxis, Sajha buses, motorbikes), prayer flags, marigold garlands, pigeons, street dogs and cows.
           Must-nots: no horizon or sky in frame at tilts above the low-tilt rule (see SKY and RANGE), no photo textures, no gloss, no bloom, no film grain, no sculpted
           volumes, no brand logos, no invented signboard text (boards print only names from OpenStreetMap), nothing from the skill's countryside example.
           References: none supplied by the owner; this spec is the target. The skill's gallery is the quality bar
           for craft only, never for content.
SUBJECT    A whole valley made of card: the twist is scale and streaming. Tiles rise on hinges as the hero approaches,
           so the city literally pops up around him and folds flat behind him. The eye lands first on the hero in
           the sharp band, then the nearest temple roof or stupa.
STOCK      Facades: cardstock with a quiet fibre. Roofs: kraft (pitched tin and tile), cardstock (flat RCC parapets).
           Temples: cardstock tiers over a kraft core, gilt roofs as matte printed gold. Ground page: watercolour
           paper (visible but quiet grain). Flags, garlands, laundry: tissue. Hills: construction card in stepped
           contour layers.
PALETTE    ground light   #D9CBB0  (dust-ochre valley page)        ground dark   #B9A98A  (shade, ploughed fields)
           lead family    #B0533A  (Newari brick), #8E3F2D (deep brick), #5A3A28 (dark timber)
           plaster        #EFE3C9  (cream, never white)            RCC concrete  #C9C2B4  (unfinished grey-beige)
           accent 1       #E8902B  (marigold)                       accent 2      #3F7DB3  (prayer-flag blue)
           gilt           #C9A24A  (printed matte gold)             moss green    #5E7A4C  (tree crowns), #A3A85A (farmland)
           ink / cut edge #2E2520 / #3B2A1F                          shadow tint   day #B98753, dusk #9B6E8A, night #2B3556
           far roof       #A08B70  (flat roofs from the free camera past 1.5 km, and in the valley overview)
           haze           #E6D6BC (day), #C9A48C (golden hour), #3A4466 (night)   water  #7E8468 (Bagmati wash)
           Saturation 0.50-0.65 by day (a colourful but dusty brief), 0.35 at night. Every piece carries one of the
           two accents against its base; cream rivets on brick, red leaves never (this is not autumn in Vermont).
LIGHT      The key is world-fixed: its azimuth and elevation come from the game clock (sun azimuth sweeps east to west
           through the day; at 12:00 it stands south-west, 235 deg, so the default north-facing view has it 55 deg to
           the left of its back, so shadows keep their world direction while the camera orbits; only the mood
           colours change by day part. The frontal fill stays camera-relative so cards read from every heading. Day: key
           #FFE2B8 at elevation ~50 deg around midday; frontal fill 0.30 of key, colour #F3E6D2; shadow tint #B98753,
           penumbra 0.25 x gap. Golden hour (16:30-17:30 game):
           key #FFB873 at elevation 28 deg, fill 0.25. Dusk: key #D9A0B8 low, fill 0.33 cool. Night: the sun is below
           the horizon, so the key is a world-fixed moon, #9FB1D9 at 0.18, elevation 45 deg from the same south-west
           corner (blended in over dusk; never lit from under the ground), fill 0.12 navy, shadows #2B3556; practicals as lit panes (shop bulbs #FFD27A, butter lamps #FFB347,
           Tihar strings #FF9E5C) and streetlight pools. Moods blend with H.mixMood as the game clock turns. The
           shadow box widens with the view distance (its soft edge stays the same width in metres).
LENS       Two camera modes. EXPLORE is the default on load: a free camera over the whole valley, distance 30 m to
           18 km, tilt from MIN_TILT_DEG (3 deg down, where the horizon is allowed) to 85 deg down,
           vertical FOV 40 deg (opening to 56 deg below 38 deg of tilt), rendered sharp with no full-screen blur pass. WALK is the hero chase camera (Drive,
           Sail and Fly reuse it): FOV 28 deg, starts 14 m behind at 38 deg down, tilt WALK_MIN_TILT_DEG (10 deg) to 60 deg, zoom
           6-40 m, 0.4 s spring lag, sharp band 40 % of the frame centred on the hero, blur to 14 px at 1080p above
           and below, depth-driven; nearest roofs and tree crowns overlap the bottom edge. A clamp tied to the
           distance keeps the camera above the ground. Where the top of the frame reaches the horizon the paper sky
           and the far range show (SKY and RANGE); above that the top of the frame is the printed page. The
           hand-off between modes is a 600 ms move, never a cut. Owner override, 2026-11-30: this project overrides
           papercraft law 6 ("camera 40-55 degrees down ... no horizon, sky") for a free camera. The 40-55 degree
           macro lens stays as the Walk default only. The camera is also the URL hash, `#x,z,distance,tilt,heading`
           (metres as integers, degrees to one decimal); opening a link restores that view, clamped to the limits.
FORMAT     Game: 16:9 at the viewport size, authored at 1920x1080, 60 fps target. Review frames 1920x1080 (capture.py
           default 1600x900 is accepted for gates). Trailer later: 1080x1920 Reel and 1920x1080, 30 fps.
GROUND     The printed valley page: dust-ochre paper with city lots a step darker, courtyards (bahal) cream, farmland
           as printed stepped terrace rows (#A3A85A on #B9A98A), roads printed as warm grey strips (#9E9385) with a
           thin darker edge and brick-herringbone print in the old-city cores, footpaths a pale line. Rivers printed
           as a grey-green wash with a 3-layer paper wave stack. Hills and the valley rim as stepped contour relief
           (card layers every 8 m of height, each a value step lighter going up, cut edges on every layer). The layers stop at
           the roads that cars drive on (not at footpaths or stairs) and at landmarks whose data asks for smooth ground.
LAYOUT     Leading line = the lane the hero stands in (streets bend twice in frame by construction). Landmarks: the
           nearest temple or stupa, always off-centre. Groups of 4-8 different pieces: a shopfront + awning + sign +
           parked motorbikes + a vendor cart; a courtyard shrine + bell + pigeons + a dog; a chowk with a pati, a
           water tap, a peepal tree. Clearings: the squares and temple plinths. Kinds of piece: 22 (buildings 9
           styles, pagoda, stupa, shrine, pati, peepal, bottlebrush, jacaranda, pole, tank, awning, sign, cart,
           motorbike cluster, bus, tempo, taxi, truck, micro, flags, garland, pigeon, dog, cow).
MOTION     Tiles rise in flat-stack order (nearest piece first) when streamed in, each piece 0.05-0.1 s after the
           last, 10 % overshoot, a 2-cycle quiver, settled by 1 s; fold in reverse when unloaded. Nothing scales or
           fades. Idle sway only on flags, laundry and awnings (small); tree crowns barely. Vehicles roll on card
           wheels, body tilts 2-3 deg on turns about a hinge at the axle. The hero walks as a paper puppet: limbs
           swing about hinges with distance walked, he turns to face the way he walks. The Walk camera follows with a
           spring (0.4 s lag); Explore pans with a short inertia, flies to a double-clicked point on a spring (at most
           800 ms) and hands off to and from Walk in 600 ms. Never cuts.
LIFE       Pigeons (perch on temple tiers and scatter from the hero), prayer-flag flutter, dust gusts along roads,
           incense smoke curling from shrines, a dog that trots and lies down, a cow that stands in the road and
           grazes; kites overhead casting small shadows by day; at night moths at lamps and Tihar lights.
TYPES      Buildings: boxFold / prismFold on the OSM footprint plan with printed facades (one print per style x
           variant, 4-6 variants each), roofs as folded kraft (pitched), printed parapet (flat) or stacked flats
           (tiers). Pagodas: stacked prismFolds with layered-flat roof tiers and struts as printed motifs. Stupas:
           H.dome + a boxFold harmika with the printed eyes + a stepped stack spire. Shrines, emblems, carved windows
           as extrudedLayerStack reliefs. Trees: crossCard (two printed planes), 3 species x 4-6 variants. Props: cards
           and small boxFolds. Vehicles: boxFold bodies with card wheels. Hero and pedestrians: 10-20 card paper models.
           Terrain: the printed page plus stepped contour relief; walking uses the existing heightfield.
SOUND      Flaps on rises (one per gesture, >= 0.5 s apart), quiet footsteps, a felt piano score in a pentatonic mode
           (Bhupali scale) that leads, paper peak 16-20 dB below it; sparse temple bells and pigeon wings as life
           sounds; traffic as soft paper rumble under driving. Nothing constant.
BANNED     Every tell in look.md section 12, plus: PBR specular or reflections, bloom, SSR, grain, chromatic
           aberration, a horizon or sky in frame above the low-tilt rule (SKY and RANGE), grey or black shadows, GLB sculpted models for anything the camera
           sees, photo textures, saturated video-game green, white paper, sticker halos, stamped clones (4-6 seeded
           variants per kind, twins 3+ widths apart), brand logos or signboard text that is not an OpenStreetMap name.
QA         capture.py frames at 1920x1080 for: x14_y17 (Hanuman Dhoka) overview, midrise and key-only; a walk along
           Asan (walk route in the card); Thamel at 20:30 (night profile); Swayambhu hill at 16:45 (dusk profile);
           Boudha overview by day. Each measured with measure.py (storybook / dusk / night) and attached with the
           printed table; a before/after pair against the previous build; `__papercraft.cards()` count stated;
           `__papercraft.clips()` for the hero at idle, walking and turning.
```

## SKY and RANGE

Owner decision, 2026-11-30: tilting low shows the sky and the mountains, in the paper look. This overrides papercraft law 6
("no horizon, sky, backdrop") from the tilt where the top of the frame reaches the horizon. Everything else holds: cut
edges, value steps, matte, no photo textures. Code: `apps/game/src/sky/` (`SkySystem`, `Backdrop`, `contour`, `Peaks`,
`clouds`, `skyMoods`); data: `data/v1/range/` (`docs/contracts.md`, section 10).

```text
LOW-TILT RULE   The sky and the range show only when the top ray of the frame reaches past the loaded pages. Explore: tilt down
                to MIN_TILT_DEG = 3 deg, vertical FOV 40 deg above 38 deg of tilt, opening to 56 deg by 20 deg of tilt, so the
                top edge is 8 deg above the horizon at 20 deg and 25 deg above it at the floor. Walk chase camera: floor
                WALK_MIN_TILT_DEG = 10 deg, FOV 28 deg, so rooftops meet the sky. The clamp that keeps the camera above the
                ground stays. A building behind the player pulls the camera in, or lifts it nearly straight down on a
                vehicle in a narrow lane (camera/cameraArm.ts). While driving the camera comes in at 16 m/s at most and is
                not nearer than the vehicle is long. On a short arm the view turns toward the vehicle. From 38 deg down to 60 deg of tilt nothing changes: the printed page is the whole view (the
                macro look), and the backdrop is neither loaded nor drawn.
PASS            Own pass drawn before the world on a cleared depth, with its own near and far planes (the far plane follows the
                view, to 162 km), so nothing z-fights at 120 km. Sky and range pixels keep their display colours: no haze
                and no grade on them. Budget: the sky card, the cut-paper clouds and the range are at most 3 draw calls
                (the limit is 4); the peak tags are a fourth, drawn after the grade.
SKY CARD        A dome that moves with the camera: three stops of a vertical gradient on cardstock with a quiet fibre, per mood
                (zenith / mid / horizon): day #9DB8CB / #C7D4D3 / #E6D8BE (pale warm blue over cream); golden hour #A9AFC7 /
                #E4C4AE / #EDB48A (peach); dusk #57548C / #9A88BC / #D2A2AE (lilac); night #10163A / #1D2859 / #36416E (navy).
                Moods blend with the clock like the rest of the world. Never grey, never a coloured fog.
SUN AND MOON    A paper sun disc (day #FFE9B5, golden #FFC98A, dusk #F0B3A0) with a halo card at the world-fixed key direction
                from the game clock. At night: pinhole stars (cream, 1-2 px, sparse) and a paper moon
                #EFE7CE with craters and a halo card, low in the sky so it is in frame at low tilt.
HAZE BAND       The paper haze joins the range to the sky: #E6D6BC by day, #C9A48C golden hour, #A8889A dusk, #3A4466 night.
                It thickens with distance (aerial perspective) and with pm2.5.
LIVE WEATHER    Hooks, driven from the weather look each frame: cloud cover brings in cut-paper clouds (three layers each:
                cut edge, shaded card, lit card; day #F4EDE0 / #C9CBD0, golden #F6D2B4, dusk #C3A4C0, night #4A5784), rank by
                rank, drifting slowly with the game clock; pm2.5 sets the haze density; rain and mist add a grey-blue tint.
RANGE           One smooth surface, cut into card layers per pixel. The pipeline's height rings are resampled with a bicubic
                curve (held between the cell corners, no overshoot) to a grid three times finer, so ridges, valleys and
                silhouettes are smooth curves and never DEM cells. The range shader quantises the true height to the layer
                step (8 m to 9 km, 40 m to 18 km, 80 m to 36 km, 160 m beyond, each a multiple of the one before), so each
                level is a flat card with its own outline and a cut edge exactly where the surface crosses it. A step is
                drawn as a flat top and the riser in front of the next card, in the proportion a stepped model shows from
                the camera (the riser is lit or shaded by which way it faces); a dark line runs along the top of each riser
                and a soft shadow lies on the card below; the lines fade out where a layer is under 3 to 7 px and the tones under 2 to 5 px. Each band is a
                value step lighter and cooler with distance. The Himalaya stand up to 1.7 times true height from 25 km to
                90 km out (a paper model reads best a little tall); the tags and the shader use the same function. Never
                voxels or pixel steps along an outline; a layer is told from its neighbour only where it is big on screen.
SNOW            Cream card #F6F1E6 (never white) above the snow line, 5,100 m minus 300 m times the north-face factor (4,800 m
                on north faces, 5,200 m on south faces). It is cut like every other layer: smooth outline, crisp edge.
PEAKS           Paper tags on thin sticks (card 168 x 62 px, stick 44 px), English in Georgia and Devanagari from the system
                stack, ink #2E2520 on plaster #EFE3C9, brick rule #8E3F2D, the height under the names. OpenStreetMap
                natural=peak with a name and an elevation, curated to 13: Manaslu, Himalchuli, Ganesh Himal, Langtang
                Lirung, Gauri Shankar, Dorje Lakpa, Jugal Himal, and the rim summits Shivapuri, Phulchowki, Chandragiri,
                Nagarjun, Champadevi, Nagarkot. At most 20 in view, none overlapping, none under the place tag, mode bar or
                clock. Explore at 40 deg of tilt or lower; Walk only at 16 deg or lower (the camera looks at the skyline).
                A tag hides behind the world where a roof or ridge stands in front of its summit.
BANNED          Photo textures, gradients smoother than the three stops, white snow, bloom, a hard black horizon line, stripes
                from alternating layers (a layer is told from its neighbour only where it is large on screen), blocky or
                pixel-stepped outlines on the range, tags over the interface.
QA              Frames at 1920x1080: Boudhanath (lat 27.7214711, lon 85.3619721, stupa in frame) at 345 m and 20 deg by day; Swayambhu at 1 km looking north-east at golden hour;
                the valley from 18 km at 15 deg; Walk at 10 deg with rooftops against the sky; Boudha at night at low tilt.
```

## How this maps onto the existing code

- The geometry pipeline (footprints, roads, props, nav, heroes.json, tiles on R2) stays. Paper replaces the LOOK:
  materials, lights, lens, post, the prop and vehicle and character models, the camera and the UI. Tile data
  (`world/tiles/*/overrides.json`, `props.extra.json`, `tile.md`) stays valid.
- Renderer: the kit is proven on `WebGLRenderer` (three 0.187.0, the version this repo already pins). The game
  moves back to `WebGLRenderer`; the TSL post stack is retired with the realistic look.
- The kit (`apps/game/src/paper/lib/`, vendored from the papercraft skill under MIT with its notice in
  `docs/credits.md`) is plumbing; every piece's outline and print is designed here, for this valley.

## Interface motion

The interface (HUD, menus, pickers, cards, toasts, the map) is fast, quiet and physical. The paper world moves by the
laws above (hinges, 8-15 % overshoot, settled by ~1 s); the interface does not. Where the two meet, this contract wins
for anything the player operates more than a few times a session. The paper rise belongs to the world and to
first-time moments only.

### Rules (the numbers are hard limits for review)

1. **Do not animate what repeats.** Mode switches (walk, drive, sail, fly), pause, map toggle, mute, HUD updates, camera
   zoom steps and every keyboard-initiated action: no open/close animation. Repeated UI appears in 0 ms.
2. **Easing.** Enter and exit: ease-out, `cubic-bezier(0.23, 1, 0.32, 1)`. Moves on screen: ease-in-out,
   `cubic-bezier(0.77, 0, 0.175, 1)`. Drawers: `cubic-bezier(0.32, 0.72, 0, 1)`. Never `ease-in`. Never the built-in
   `ease-out` alone (too weak). Hover and colour: `ease`. Constant motion (meters, progress): `linear`.
3. **Durations.** Buttons 100-160 ms; tooltips and small popovers 125-200 ms; dropdowns and pickers 150-250 ms; cards
   and drawers 200-300 ms (the only things allowed to reach 300). Nothing in the interface is longer than 300 ms except
   first-time narrative moments (a tour caption, "Fare paid"), which may take the
   paper rise (<= 600 ms) once.
4. **Physics.** Enter from `scale(0.95)` + `opacity: 0`, never `scale(0)`. Pressables get `transform: scale(0.97)` on
   `:active` (100-160 ms). Popovers scale from their trigger (`transform-origin` at the trigger); modals stay centred.
   Crossfades that look like two objects get `filter: blur(2px)` during the swap (never more than 20 px).
5. **Tooltips.** Delay the first (400-600 ms), then adjacent tooltips open instantly with no animation while one is open.
6. **Gestures are interruptible.** CSS transitions or springs, never keyframes, for anything triggered rapidly (toasts,
   pickers, the map drawer). Drawers dismiss on a flick: velocity above 0.11 px/ms dismisses regardless of distance;
   damping, not a wall, past the natural boundary; pointer capture during drag; ignore extra touches.
7. **Never drop frames.** Animate only `transform` and `opacity`; no layout properties; never set CSS variables on a
   parent during a drag (set `transform` on the element). The world renders at 60 fps underneath; UI motion must not
   take a millisecond from it.
8. **Edge cases, invisibly.** Hover styles only under `@media (hover: hover) and (pointer: fine)`; honour
   `prefers-reduced-motion` (keep opacity, remove movement); pause timers (momo heat bar, toasts, tour) when the tab is
   hidden; the game clock keeps real time.
9. **Great defaults.** One toast system mounted once, called from anywhere; one picker component; one card component;
   consistent spacing and type scale; stagger lists 30-80 ms per item and never block input on it.
10. **Review in slow motion.** Every UI PR attaches a 5x slow-motion capture of each new transition (`?slowmo=5`
    multiplies every card duration), plus the duration and easing used, in a Before/After table.

### Paper and speed, reconciled

A paper tag or card can still read as paper at 180 ms: a 3-4 degree hinge tilt from its anchor with ease-out, cut edge
and shadow already present, no overshoot. Save the springy rise for the world and for first-time moments.

### How the game applies it (`apps/game/src/ui/`)

| Who opens or closes it | Motion | Where |
|---|---|---|
| a key (P pause, M map, J missions, N sound, Esc, Enter, digits) | none, 0 ms | `motion.ts` `motionFor('key')` |
| a pointer press (pause button, Resume, Controls, Got it, a mission row) | 180 ms in, 140 ms out: the card's hinge tilts 4 degrees and the sheet scales from 0.95, ease-out, no overshoot | `motionFor('pointer')` |
| a system event now and then (a mission ending after the first) | 240 ms in, 160 ms out, the same tilt | `motionFor('system')` |
| a first-time moment (the first mission banner of a session) | one paper rise, 560 ms in (a sampled spring, one 9.5 % overshoot), 200 ms out | `motionFor('first-time')` |
| reduced motion | opacity only, 120 ms in, 100 ms out | `motionFor(_, true)` |

HUD tags (place, clock, speed, waypoint) change in place and never animate. The stylesheet (`paperUi.css`) is held to
this section by `motion.test.ts`: no `ease-in`, no keyframes, only `transform` and `opacity` in a `transition`, hover
only under the pointer media query, a reduced-motion block, `scale(.97)` on press and `scale(.95)` for the closed
card. `?slowmo=5` slows every card transition five times for review captures; `?debug` shows the plain-text status line.

#### The Drive interface (`ui/ModeBar.ts`, `DrivePicker.ts`, `ActivityHud.ts`, `Toaster.ts`, `ui/driveUi.css`)

Built from the same pieces (`Card`, `.tag`, `.sheet`, `.btn`), so every opening follows the table above.

| Piece | Opens by | Motion | Notes |
|---|---|---|---|
| Mode bar (Walk / Drive / Sail / Fly) | always there | switching the selected mode: none, 0 ms | a pressed tab takes the shared `scale(.97)` press (120 ms) |
| Mode tooltip | hover or focus | 160 ms opacity and `scale(.97)` to 1, ease-out; the first waits 500 ms, the next ones open at once with no animation (`TooltipTiming`) | |
| Drive picker | the Drive tab (pointer) / `G` (key) | pointer: the 180 ms hinge tilt, scaled from the Drive tab; key: none | Esc closes by key (0 ms); a press outside closes by pointer (140 ms) |
| Sail and Fly pickers (`ModePickers.ts`) | the Sail or Fly tab (pointer) / `B`, `T` (key) | pointer: the 180 ms hinge tilt, scaled from the tab; key: none; choosing a row with a digit: 0 ms | one picker open at a time; Esc closes by key (0 ms); a press outside closes by pointer (140 ms); the Dunga / Pedal switch and the rows change in 0 ms |
| Mode notice ("No bank in reach") | a refused launch or a landing | none, 0 ms in and out, held 3.2 s on a timer that stops on a hidden tab | |
| "Drive here" card on the full map | a click on the map | the 180 ms tilt, scaled from the clicked point | the map itself opens and closes in 0 ms |
| Activity tag (meter, heat bar, route strip, rating) | the activity starting | the 240 ms system tilt, once | what it shows (the fare, the heat bar, the distance) changes in 0 ms, never animates |
| Question card ("Meter ma jaane ho?", a ride request) | a passenger or a request | the 240 ms system tilt; answered with a key (`1`, `2`): 0 ms | stands above the vehicle so the person asking stays in view |
| Toasts ("Fare paid", "Order liyo!") | an activity event | the 240 ms system tilt; the first of each narrative kind ("Fare paid", "Momo aayo! Dhanyabad!") takes the paper rise once (560 ms) | dismissed by a flick above 0.11 px/ms or a drag past 80 px, pointer captured, extra touches ignored; timers pause on a hidden tab (`PausableTimer`, `VisibleClock` in `timing.ts`) |

`driveUi.test.ts` holds `driveUi.css` to the contract (only `transform` and `opacity` transition, ease-out, no keyframes, tooltip
inside 125-200 ms, no transition on the heat bar or route fill), and `timing.test.ts` the flick, damping, hidden-tab and tooltip rules.

### Type and colour of the paper interface

Latin text is set in `Georgia, 'Times New Roman', serif`; Devanagari in the system stack `'Noto Sans Devanagari',
'Kohinoor Devanagari', 'Devanagari Sangam MN', 'Nirmala UI', 'Mukta', 'Lohit Devanagari', sans-serif`. No font file
ships. Ink is `#2E2520`, card faces are the plaster `#EFE3C9` (never white) with the fibre of `STOCK`, the one accent is
Newari brick `#8E3F2D`, and the shadow tint follows the hour (`#B98753` by day, `#9B6E8A` at golden hour and dawn,
`#2B3556` at night).
