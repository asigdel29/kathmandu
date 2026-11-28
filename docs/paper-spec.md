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
           Must-nots: no horizon or sky in frame, no photo textures, no gloss, no bloom, no film grain, no sculpted
           volumes, no brand logos or real signboard text, nothing from the skill's countryside example.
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
           haze           #E6D6BC (day), #C9A48C (golden hour), #3A4466 (night)   water  #7E8468 (Bagmati wash)
           Saturation 0.50-0.65 by day (a colourful but dusty brief), 0.35 at night. Every piece carries one of the
           two accents against its base; cream rivets on brick, red leaves never (this is not autumn in Vermont).
LIGHT      Day: key #FFE2B8, azimuth 55 deg off the camera axis (toward the camera's left), elevation 50 deg; frontal
           fill 0.30 of key, colour #F3E6D2; shadow tint #B98753, penumbra 0.25 x gap. Golden hour (16:30-17:30 game):
           key #FFB873 at elevation 28 deg, fill 0.25. Dusk: key #D9A0B8 low, fill 0.33 cool. Night: moon key #9FB1D9
           at 0.18, fill 0.12 navy, shadows #2B3556; practicals as lit panes (shop bulbs #FFD27A, butter lamps #FFB347,
           Tihar strings #FF9E5C) and streetlight pools. Moods blend with H.mixMood as the game clock turns.
LENS       Vertical FOV 28 deg; pitch 46 deg down (zoom range 40-54); sharp band 40 % of the frame centred on the hero;
           blur to 14 px at 1080p above and below, depth-driven; nearest roofs and tree crowns overlap the bottom
           edge. No horizon ever: the page runs past every edge. The street-level camera stays only behind
           `?view=street` for debugging and is not in the UI.
FORMAT     Game: 16:9 at the viewport size, authored at 1920x1080, 60 fps target. Review frames 1920x1080 (capture.py
           default 1600x900 is accepted for gates). Trailer later: 1080x1920 Reel and 1920x1080, 30 fps.
GROUND     The printed valley page: dust-ochre paper with city lots a step darker, courtyards (bahal) cream, farmland
           as printed stepped terrace rows (#A3A85A on #B9A98A), roads printed as warm grey strips (#9E9385) with a
           thin darker edge and brick-herringbone print in the old-city cores, footpaths a pale line. Rivers printed
           as a grey-green wash with a 3-layer paper wave stack. Hills and the valley rim as stepped contour relief
           (card layers every 8 m of height, each a value step lighter going up, cut edges on every layer).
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
           swing about hinges with distance walked, he turns to face the way he walks. Camera follows with a spring
           (0.4 s lag), never cuts.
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
           aberration, a horizon or sky in frame, grey or black shadows, GLB sculpted models for anything the camera
           sees, photo textures, saturated video-game green, white paper, sticker halos, stamped clones (4-6 seeded
           variants per kind, twins 3+ widths apart), real brand names or legible signboard text.
QA         capture.py frames at 1920x1080 for: x14_y17 (Hanuman Dhoka) overview, midrise and key-only; a walk along
           Asan (walk route in the card); Thamel at 20:30 (night profile); Swayambhu hill at 16:45 (dusk profile);
           Boudha overview by day. Each measured with measure.py (storybook / dusk / night) and attached with the
           printed table; a before/after pair against the previous build; `__papercraft.cards()` count stated;
           `__papercraft.clips()` for the hero at idle, walking and turning.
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

The interface (HUD, menus, pickers, cards, toasts, the map) follows `research/ui-craft.md` in the ops repo, which lands in this document as its own section with card P7: repeated actions do not animate, enter/exit is ease-out under 300 ms, physics from scale(0.95), only transform and opacity move. The paper rise belongs to the world and to first-time moments only.
