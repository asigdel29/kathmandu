# Runbook: a landmark (hero) in paper

A hero is a landmark standing on its own site: a stupa, a pagoda, a shikhara, or a square of them. It is built in code
from a recipe, `world/heroes/<slug>/paper.json`, with the landmark kit in `apps/game/src/paper/landmarks/`. There is no
model file. A hero that still has a model file is flagged `legacy` in the manifest and stays loadable until its card is
done. Target look: `docs/paper-spec.md`; method for the look: `docs/runbooks/look.md`.

## 1. Read, then pick the kit

1. Read the card, `docs/paper-spec.md` (STOCK, PALETTE, LIGHT, TYPES) and `docs/contracts.md` section 3.5 (the hero
   frame: origin at the anchor, +x east, +z south, before `rotationDeg`).
2. Pick the kit from the landmark's real form; nothing else is needed:

| Landmark | `kit` | Built as |
|---|---|---|
| Stupa (Swayambhu, Boudha, Chabahil) | `stupa` | dome of slices, a harmika box with the printed eyes on four faces, a thirteen-step spire as a stepped stack, a printed umbrella, flags |
| Pagoda (Pashupati, Taleju, Nyatapola) | `pagoda` | stacked prism-fold storeys, one layered-flat roof tier per storey (kraft or gilt), struts and carved-window prints, a printed gilt finial |
| Shikhara (Krishna Mandir) | `shikhara` | a stepped stack of die-cut layers on a podium, optional arcaded storeys and corner towers |
| A square or court | `ensemble` | `parts`: any of the above plus `facade`, `plinth`, `lion` (a card pair), `column`, each placed in the hero frame |
| A palace front (Singha Durbar) | `ensemble` with a `facade` part | one long wall of equal bays under one cornice, an arcade on the ground storey, an optional portico with a pediment over the middle bays, optional end pavilions; `plaster` is `white`, `pink` or `brick` |

3. Stairs the hero climbs are `plinth` (thin treads on stepped stringers; the schema rejects a rise over 0.2125 m, an
   eighth of the 1.7 m hero). `plinth.fit: "ground"` lengthens the stair until its foot lands on the terrain.
   The top tread of a fitted stair is the landing `at`, on ground that rises or falls. Put `at` on the edge of the terrace, not inside it.
   A `podium` (pagoda, shikhara) and a stupa `plinth` are walk surfaces: the hero stands on the lid of each level.
   A stair joins a podium when its top tread ends at the edge of a level and at the height of that level.
   One level is `rise` + 0.06 m high (the lid card). The hero steps 0.45 m: a higher level is a wall that he must jump.
4. The ground the landmark stands on is `site`: `terrace` (a flat lid over the anchor with stone walls), `page` (a printed
   region of paving or ghats, plus an optional `river` polyline), or `none`. Its outline is the footprint in `hero.json`;
   do not draw a second one.
   The terrace stands on the ring as `hero.json` gives it. The ring can start on any edge.
   A lake or a tank is `site.water`: `{ "elevation": <m above sea level>, "ring"?: [[x, z], ...] }` (any `kind`). The kit
   draws one level sheet of water on the ring (the footprint when it names none) with a shore band, and the game cuts
   the terrain under the ring to 0.5 m under the water (deeper next to a steep bank, so the shore lands on the outline
   and not on the 12.5 m terrain grid), prints no contour card on it or within 18.75 m of its edge, does
   not print the tile's own water there, and floats the boats at the same level. Take the elevation from the terrain:
   at or a little under the lowest ground on the outline (`streamer.heightAt`), so no stretch of shore lies under the
   water. The hero wades on the cut ground: the water is no walk surface. An islet is `islands: [{ "ring", "height" }]`
   in `site.water`: a stone-rimmed tube from under the water to `height` m over it with a planted top (keep the ring
   convex; it is no walk surface either).
5. Every ensemble part stands at the anchor height (the terrace lid on a terrace site) unless it sets `ground: "fit"`.
   On a sloping site a part at the anchor height sinks into the rising side and floats over the falling side. A fitted
   part stands on the ground under its own plan (the hull of its cards at its base; the terrain, or the terrace lid
   where the plan is on it):

   | Part field | Effect |
   |---|---|
   | `ground` | `anchor` (the default when absent) or `fit` |
   | `fitTo` | with `fit`: `low`, the lowest ground under the plan (the default; it floats nowhere and sinks by the slope across it), `mid` (half way), or `high`, the highest ground (it sinks nowhere) |
   | `baseY` | metres added to the height the part stands at (over the anchor, or over the fitted ground), for a part set into its ground on purpose; not on a stair with `params.fit: "ground"` |

   Where a fitted part stands over its lowest ground, a stone skirt on its plan reaches from its base to 0.3 m into
   the ground there, so no gap shows under it. Its lid is a walk surface; where the part crosses a terrace edge with its
   base on the terrace lid, the skirt has no lid card (it would lie in the lid's plane). Use `high` for a building and
   `low` or `mid` for a stair stand that the hero walks into from the ground. A stair with `params.fit: "ground"` is already fitted and
   takes neither field. The fit follows the smooth heightfield, as the printed page does. On a hill drawn as 8 m card
   layers (`paper/page/contour.ts`), probe the visible step tops in the game as well. In the README, give the slope
   under each fitted part (the lowest and highest ground) and the level you chose.

## 2. Write the recipe

`world/heroes/<slug>/paper.json` (`PaperRecipe` in `packages/schema/src/paper.ts`; every field is documented there):

- `kit`, `params`: sizes in metres at surveyed scale; `scale` is the toy scale (stupas are built nearer and chunkier,
  0.4-0.5, so the spire stays in frame; squares 0.8).
- `seed`: every print and every variant derives from it; change it to get another variant, never a hand-edit of a print.
- `accents`: two palette hexes, each piece carries one against its base (marigold and flag blue by default).
- `yawDeg`: the temple's own axis against north. `plinth`, `plinthAt`: the stair and where its top tread meets the site.

Prints come from the kit and the palette. Photos and plans are references for motifs, proportions and silhouette only:
read what a roof, a window or a band is made of, then say it in a few big inks and one ornament. Nothing is traced,
nothing is pasted in, no image file enters the repository. The spec's BANNED line applies: no legible signboard text, no
brand names, no gloss.

Keep the photo links in `hero.json.references`, and state in the PR the tier count, roof pitch and stair steps you took
from them.

## 3. Check

```sh
bun run pipeline validate --heroes <slug>      # the recipe against the schema, the footprint, the stair rise
bun run typecheck && bun run test
WORLD_BASE_URL=http://localhost:5171/world/ bun run pipeline manifest
```

The manifest carries the recipe and its footprint in the hero frame, `legacy: false`. Run the game with
`KTM_WORLD_DIR=<repo>/dist bun --cwd apps/game vite --port 5171` and open `?hero=<slug>&t=<time>`.

## 4. The QA frame and the measure gate

One frame per hero at the time of day the card names (12:00 by day, 16:45 dusk for hilltops), 1920x1080, from the capture
hook on the fixed clock, never a grab of the running loop:

```sh
uv run --with playwright --with numpy --with pillow python $PAPER_KIT/scripts/capture.py apps/game \
  "look=<x>,<z>,<dist>" --size 1920x1080 --page "index.html?dev=http://localhost:5171&hero=<slug>&t=12:00"
uv run --with numpy --with pillow python $PAPER_KIT/scripts/measure.py <frame>.png --profile storybook   # dusk: --profile dusk
```

`<x>,<z>` is the anchor in world metres (`lonLatToLocal(lon, lat)`); `<dist>` 50-90 puts the landmark in the sharp band
with its site. Tall landmarks are cut by the top edge unless the top is the point (a stupa spire: nearer, top in frame).
Look at the frame at 100 % and at a 3x crop. It must show: the landmark as thin printed cards with visible thickness, a
dark cut edge with a pale lip on the lit side only, a coloured contact shadow under every part, a printed site with a torn
or stepped edge, no sky or horizon, nothing glossy, the hero reachable on the stair. Fix with the seed, the proportions
and the kit parameters; if the kit cannot say it, extend the kit in a code card, not in the recipe.

Attach: the frame, the measure table as text, a 3x crop, and a before/after pair of the same view (the previous build
with the same `look=`). `__papercraft.clips()` must be empty when a hero stands on the stair.

## 5. The PR

Branch from the card, touch `world/heroes/<slug>/**` only, commit `feat(hero <slug>): paper recipe`, label `hero`.
Body sections as in the worker rules, with the frame and the table under `## Test Evidence`. CI runs
`pipeline validate --heroes`. Request review from `dot`; the reviewer merges.
