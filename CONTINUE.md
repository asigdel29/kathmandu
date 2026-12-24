# Continue here

This file is the entry point for anyone who picks up the Kathmandu World. It says what exists, what is left,
and how to do each kind of remaining work. Read it first, then `docs/contracts.md`.

State on 2026-12-05.

## 1. What exists

- A browser game: a paper-craft replica of the whole Kathmandu Valley (Three.js, no install). Walk, drive
  (tempo, taxi, motorbike, bus, truck), sail and fly; traffic, pedestrians, missions, day-night cycle, live
  weather, live aircraft, 42 landmarks in the tour, photo mode, map, save and resume.
- Live app: https://kathmandu-9av.pages.dev (Cloudflare Pages project `kathmandu`).
- World host (public, read-only): https://pub-df2d6eb6805a419e86048072c49bc1c8.r2.dev/ (R2 bucket
  `kathmandu-world`). It holds `manifest.json`, every built tile, and every pipeline input under `data/v1/`
  (features, terrain, places, signage, transit, `partition-summary.json`). A fresh clone needs nothing else.
- The world is a grid of 1,530 tiles of 800 m (`docs/contracts.md` section 2): 1,419 content tiles and 111
  terrain-only tiles. Every tile builds from open data with pipeline defaults. A curated tile also has
  `world/tiles/<id>/` (overrides, extra props, notes).
- 142 tiles are curated. 4 landmarks (heroes) of 45 have their own model: `boudhanath`, `pashupatinath`,
  `patan-durbar-square`, `swayambhunath`.

## 2. What is left (GitHub issues)

| Issue | Work | Size |
|---|---|---|
| #208 | Curate the remaining 1,277 content tiles (polish, not needed for v1) | about 30 min per tile |
| #209 | Build the remaining 41 landmarks as paper recipes | 1-3 h per landmark |
| #210 | G9j: 2 ms main-thread frame time (two owner decisions first) | 2-3 days |
| #211 | G13: gamepad and touch controls | 1-2 days |
| #212 | Publish from CI: the `CLOUDFLARE_API_TOKEN` secret, then world rebuilds and app deploys run on merge | half a day after the secret |
| #213 | Release v1 checklist | 2-3 days |

Open PRs at the stop (check with `gh pr list`):
- #214 `tile x26_y20` (CI green, not reviewed), #217 `hero nyatapola`, #218 `tile x40_y06` (CI was running).
  Review them with `docs/runbooks/dot-review.md`, then land with `tools/ops/land-prs.sh <n>`.
- Drafts #219 `hero dharahara`, #220 `hero kasthamandap`, #221 `tile x20_y14`: partial files. Finish, then mark ready.

Suggested order: land the open PRs; #212 (so merges go live without hand work); #210 and #211; tiles and
landmarks in parallel, centre first (#208 lists them by row, row 17-18 is the old core); #213 last.

v1 scope: an uncurated tile counts as done for v1. It builds from open data with pipeline defaults, and curation
(#208) is polish that can land after the release. v1 needs the open PRs landed, the landmarks of #209, #210-#213
and the feel issues #361-#374.

## 3. Set-up

```
git clone https://github.com/asigdel29/kathmandu && cd kathmandu
bun install --frozen-lockfile
export WORLD_BASE_URL=https://pub-df2d6eb6805a419e86048072c49bc1c8.r2.dev/      # pipeline
export VITE_WORLD_BASE_URL=$WORLD_BASE_URL                                     # dev server and app build
bun run typecheck && bun run test
bun run dev            # http://localhost:5173 ; ?tile=x14_y17 starts at Basantapur
```

- Blender (landmark builds only): `/Applications/Blender.app/Contents/MacOS/Blender` on macOS, version 5.1.
- Shots: `bun run pipeline shot <id> --views iso,street --base http://localhost:5173` (Playwright Chromium).
- Trailer (60 s, Durbar Square to Swayambhunath at sunset): `bun run trailer -- --base http://localhost:5173`
  (`tools/trailer/README.md`). The video goes to `dist/trailer/`; it is not committed.
- The dev server reads the world from `VITE_WORLD_BASE_URL` (default `/world/`; without it or the link below the
  manifest is a 404). The pipeline reads `WORLD_BASE_URL`. To view local builds, link them:
  `ln -s ../../../dist apps/game/public/world`. Remove the link again before `bun run build:app`, or the whole
  `dist/` goes into the app bundle.
- Uploads to R2 need `wrangler` logged in to the account that owns the bucket, or `CLOUDFLARE_API_TOKEN` and
  `CLOUDFLARE_ACCOUNT_ID` set. Only the owner has these.

## 4. Rules for every change

1. One task, one branch, one PR. Never push to `main` (it is protected: `ci / test` and `ci / tiles` must pass).
   Never rebase or force-push a pushed branch; to update it, `git merge origin/main`, re-run tests, push.
2. Commit as `Anubhav Sigdel <64096825+asigdel29@users.noreply.github.com>`. Conventional Commits, for example
   `feat(tile x14_y17): curate Basantapur`, `perf(game): ...`.
3. No tool names, model names, "AI", "assistant", "agent", "generated" or `Co-Authored-By` in commits, code,
   comments, docs, `tile.md`, PR titles or PR bodies. Describe what the change does.
4. PR body sections in this order: `## Why`, `## What`, `## How to Review`, `## Test Evidence` (real command
   output), and nothing after. Template: `.github/pull_request_template.md`. No personal details in commits,
   code, docs, PRs, issues or comments: no email other than the commit address in rule 2, no local machine path
   (`/Users/...`), no employer name.
5. Touch only the paths the task allows. Tile PRs: `world/tiles/<id>/**`, label `tile`. Landmark PRs:
   `world/heroes/<slug>/**`, label `hero`. CI (`scope-check`) rejects other files on labelled PRs.
6. Code: test first (failing test, implement, passing test). Pin exact versions in `dependencies`. ESM only.
7. Docs follow Simplified Technical English: short sentences, active voice, one instruction per sentence.
8. The look is paper (`docs/paper-spec.md`). Interface motion: no animation on repeated actions; enter and exit
   ease-out `cubic-bezier(0.23, 1, 0.32, 1)`; buttons 100-160 ms; transform and opacity only; honour reduced motion.

## 5. How to do each kind of work

- A tile: `docs/runbooks/tile.md`. The tile kit is in the pipeline: `new-tile` (inputs, builds, facts, starter files),
  `check` (the mechanical review, also in `ci / tiles`), `shot --walk` (the review frames) and `tile-pr` (the PR body).
- A landmark: `docs/runbooks/hero-worker.md` and `docs/paper-spec.md`.
- Review a PR: `docs/runbooks/dot-review.md` (the checks and the frames; section 8 is for tile PRs).
- Look gate and frames: `docs/runbooks/look.md`. Sound: `docs/runbooks/sound.md`.
- Browser smoke for a release (Chromium, WebKit, Firefox): `bun run smoke`. Results go to `docs/perf.md`.
- Land reviewed PRs: `tools/ops/land-prs.sh <n> [<n> ...]` (updates the branch, reruns a flaky check once,
  squash-merges).
- Publish the world after tile or pipeline merges: `tools/ops/rebuild-world.sh 3` until #212 moves it to CI.
  In CI, `publish.yml` runs `tools/ops/publish-tiles.sh` (the same three passes) when the `CLOUDFLARE_API_TOKEN` secret is set.
  It publishes the tiles that changed since the last publish run that passed (`tools/ops/publish-plan.sh`).
  It does not rebuild the world from a push. A new `PIPELINE_VERSION` fails that one run with a message:
  run `rebuild-world.sh` then. `publish.yml` started by hand with `all=true` also rebuilds all tiles, in more than one run.
  Then deploy the app: `rm -f apps/game/public/world`,
  `VITE_WORLD_BASE_URL=$WORLD_BASE_URL bun run build:app`,
  `cd apps/game && bunx wrangler@4.122.0 pages deploy dist --project-name kathmandu --branch main`. Run it in
  `apps/game`: from the root it leaves out the server functions (`apps/game/functions`). First deploy the same
  `dist` with `--branch rc`, and run the smoke test on the address that it prints (`KTM_SMOKE_BASE=<address>`).
  A tile-format change needs the app that reads it deployed before the manifest is published.
- Check the published world: `bun run pipeline validate-all` (add `--warnings` to list the warnings). The command
  reads the manifest and the small files of every tile from the world host. It does not download geometry. It
  prints the errors and the counts, and it exits with 1 when a tile has an error. A full run takes about 7 minutes.
  `docs/release.md` records the last result for the release (#213).
- Design history and the remaining phase-2 specs: `docs/plan.md` (`docs/contracts.md` wins where they differ).
- Feature notes: `docs/vehicles.md`, `docs/flights.md`, `docs/sail-fly.md`, `docs/controls.md`, `docs/credits.md`.

## 6. Running many tasks in parallel

The first 145 tiles and all features were built by many parallel workers, one task per git worktree, each ending
in one PR and a separate review. What worked:

- At most 4 tile tasks and 3 landmark tasks at the same time on one laptop; more drives the load too high for
  shots and builds. Throughput was 20-36 merged tiles per day.
- Each task gets its own worktree (`git worktree add .worktrees/<task> -b <branch> origin/main`), its own dev
  server port (`--port 51xx` and `--base http://localhost:51xx` for shots), and kills what it started.
- In a worktree, link the inputs instead of fetching them again: `ln -s <main checkout>/data data`.
- Review is a separate step from the work, by a different person or session, against `docs/runbooks/dot-review.md`.
  Merge only after the review passes and CI is green.
- Tiles next to each other do not conflict (each PR touches only its folder). Land them in any order.
- Code PRs conflict often. Land them one at a time and merge `main` into the next before review.
- Seed tiles centre-out: #208 lists them by row; the old core (rows 16-19, columns 13-17) matters most.

## 7. Known pitfalls

- `bun install --frozen-lockfile` before any build after a merge: a new dependency otherwise fails every tile.
- Validation compares nav seams with every neighbour, terrain tiles included. Rebuild all neighbours before
  you validate, or a fresh tile fails against a stale neighbour.
- Never publish a manifest entry for objects that are not on R2. `rebuild-world.sh` drops failed tiles so the
  merged manifest keeps their last published build.
- A pull request that changes only tile data takes a short path in `ci / test` (pipeline, schema, geo and script tests).
  `ci / tiles` builds, validates and checks changed tiles when the world host is set. Check removals on the map even after a pass.
- The `ci / tiles` screenshot step is informational. A red shot step on an otherwise green tile PR is not a
  reason to reject; rerun it once.
- Run `wrangler` with stdin from `/dev/null` and `CI=1` in scripts, or it can wait on a prompt.
- Hosted CI runners render in software. Frame-time numbers from CI are not desktop numbers (see #210).
