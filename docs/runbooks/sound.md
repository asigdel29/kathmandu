# Runbook: the paper sound and the score

All sound is paper and is made in code (`apps/game/src/audio/`, on `apps/game/src/paper/lib/paper-sound.js` and
`paper-music.js`). The one recording left is the car horn (`apps/game/public/audio/horn.mp3`, `docs/credits.md`).
Nothing is constant: there is no ambience loop. Silent until the first key or pointer press; `N` toggles mute (the
paper UI's control calls the same `GameAudio.toggleMute()`).

## What speaks

| Sound | Module | Rule |
|---|---|---|
| Flaps | `paperSfx.ts` (`FlapPlanner`), `TileStreamer.onGesture` | one per gesture (a tile starting to rise or fold, not one per building), never closer than 0.6 s (the planner keeps the loudest of a step's gestures), warm preset (>= 80 % of energy under 1.5 kHz), panned and softened by distance |
| Footsteps | `paperSfx.ts` (`FootfallTracker`, `footSurface`) | one per half turn of the gait phase while walking on the ground; page (soft) and brick core (a little firmer) differ slightly |
| Driving rumble | `graphs.ts` (`Rumble`), `rumbleLevel` | follows speed, silent at rest |
| Score | `bhupali.ts` (`ScoreSequencer`) | felt piano, Bhupali only (Sa Re Ga Pa Dha, any octave), phrases that come home on Sa, Ga or Pa, rests between them and a long rest (>= 14 s) now and then; 60 bpm by day, 46 at night and 0.68 x the velocity |
| Enter and exit | `paperSfx.ts` (`ActionSounds`, `synthKnock`), `Audio.ts` (`door`) | E at a vehicle: one small flap and a soft card knock after it; the player's actions have their own flap planner, so a second press within 0.6 s is silent |
| Crash knock | `vehicles/impact.ts` (`ImpactDetector`), `Audio.ts` (`impact`) | a loss of more than 2 m/s of the driven vehicle's speed in one physics step is one impact (strength 1 at 15 m/s); one card knock whose level follows the strength (`knockLevel`, at most 0.2, above a flap); the bounces after it do not stack (0.4 s settle, and the planner's 0.6 s) |
| Bells and pigeon wings | `life.ts`, `temples.ts` | rare, only within `BELL_RANGE_M` of a temple or shrine |

## Levels

The piano leads. `PAPER_VOLUME` is set so a flap peaks about 18 dB under the piano's loudest note; the capture
mix keeps the same relation (`--paper-ratio 18`).

## Checking it

`window.__papercraft.renderAudio(seconds, { from })` renders the paper and music stems of the run the hook has logged
(`restart()`, `step()`, `walkPath()`), through the same synthesis as the page. `capture.py --audio` mixes them and
prints the level relation and the paper stem's share of energy under 1.5 kHz:

```sh
uv run --with playwright --with numpy --with pillow python $PAPER_KIT/scripts/capture.py apps/game \
  "walk20:route=20,30,3.2;-6150,-480;-6120,-470;-6110,-440;-6140,-430" --audio --size 1920x1080 \
  --page "index.html?tile=x14_y17&x=-6169&z=-463&t=12:00"
```

Use `t=20:30` and tile `x15_y18` for the night score. Tests: `bhupali.test.ts` (only Bhupali degrees, rests, night is
slower and quieter), `paperSfx.test.ts` (flap spacing, warmth, footfalls, rumble, the door and crash sounds, the knock), `vehicles/impact.test.ts` (the impact rule), `e2e/crash.spec.ts` (a crash into a wall is one impact, and the offline render has the knock), `life.test.ts`, `temples.test.ts`.
