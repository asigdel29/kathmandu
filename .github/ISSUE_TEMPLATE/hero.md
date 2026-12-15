---
name: Landmark
about: Build one landmark as a paper recipe
labels: hero, paper
---
Landmark: `<slug>` - <name> (tier <A|B|C>, tile `<tile>`), entry in `world/heroes/heroes.json`.

Follow `docs/runbooks/hero-worker.md` and `docs/paper-spec.md`. Allowed paths: `world/heroes/<slug>/**`.

## Acceptance
1. `bun run pipeline validate <tile>` passes; the landmark loads from `paper.json` (no GLB).
2. One review frame at the spec's time of day (12:00; 16:45 for hilltop stupas), measured, plus a 3x crop.
3. Silhouette and proportion match the real landmark: tier count, roof pitches, plinth steps, with sources in `hero.json`.
4. One PR labelled `hero`, CI green, reviewed per `docs/runbooks/dot-review.md`.
