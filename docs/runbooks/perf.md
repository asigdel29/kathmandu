# Runbook: frame time and draw calls (`bun run perf`)

The speed figures of the game and how they are held. The owner's figures are in `apps/game/perf/budgets.json`
(`target`); what a build must hold today is the `limit` set. Issue #210 is the work toward the targets.

## Measure

```sh
export WORLD=https://pub-df2d6eb6805a419e86048072c49bc1c8.r2.dev/
bun run perf -- --profile desktop --runs 3 --no-repeat --world-url $WORLD --world-cache dist/perf/world-cache
```

- Check the host load first (`uptime`). Measure only when the 1-minute load is under 20 on a 12-core machine. Write the
  load in the pull request. A busy host makes every time figure longer, and the same build reads 2 to 3 times slower.
- Compare two builds in turns on the same host: `--root <checkout of main>` measures main with this harness.
- `--census` prints the draw calls of each view by owner. `--cpuprofile` prints the 15 largest costs of a frame
  (`--readable` keeps the function names). `--alloc` prints what the route allocated, by function.
- `--serve --port 5185` serves the build and the world as the route sees them, and keeps running. Use it to look at a
  frame by hand.

## The figures of #210

| Figure | Row of the table | Owner target | How it is held |
| --- | --- | --- | --- |
| Main-thread frame time | `main-thread ms per frame, Explore / Walk` | p95 2 ms | Local run on a GPU (`--check`) |
| Input to state | `... of which the handler alone` | p95 0.5 ms | Every runner, CI too |
| Frames over 16.7 ms | `frames over 16.7 ms on the main thread` | 0 | Printed |
| Draw calls in the core view | `draw calls and triangles in the core view (Walk in Asan)` | 150 | Local run on a GPU |
| GPU uploads per frame | `GPU uploads per frame (p95 / max)` | p95 1 ms | Local run on a GPU |
| Heap allocated per frame | `heap allocated per frame (Explore, Walk)` | 0 KB | Printed, never held |

The core view is the Walk in Asan: the median draw calls of the frames of the walk. The upload time is the main-thread
time of `texImage*`, `texSubImage*`, `texStorage*`, `bufferData`, `bufferSubData` and `generateMipmap` in each frame.
The allocation is the growth of the JS heap from one frame to the next, over the frames in which no collection ran.

## One draw a card (`?cards=kit` to compare)

The pigeons, the boats and the aircraft are built by the paper kit with three material groups a card (face, side and
back): three draws in the camera pass and three in the shadow pass. By default (owner decision 1 of #210, on since
#523) `paper/flatten.ts` prints each of their cards on one shared sheet, so a card is one draw in each pass. Add
`?cards=kit` to the address to keep the kit's three groups, for example to compare the look or the draw calls of the two
(`?cards=one` is the default and changes nothing). The setting is read once, when the page loads.

## Why CI does not fail a frame-time regression

The hosted runners (`ubuntu-latest`) have no GPU. Chromium draws with SwiftShader there, so a frame takes 10 to 50 times
as long as on a player's machine, and the draw calls follow a slower route. `ci / perf` runs with `--ci`: the result has
`hardware: false`, and the check holds only the figures that do not depend on the machine (bytes, core JS, the input
handler, the draw calls of one tile).

To hold the frame time, the draw calls of the core view and the upload time in CI, the project needs a runner with a
GPU. This is open owner decision 2 of #210. What it takes:

1. **A machine.** One of these:
   - A self-hosted runner on a Mac with Apple silicon (the machine the local figures come from). Install the GitHub
     Actions runner as a service (`./svc.sh install`) under a user that is logged in to a desktop session. Chromium needs
     a window server for the GPU; a headless session falls back to software.
   - A GitHub larger runner with a GPU (`gpu-t4-4-core`, Linux, NVIDIA T4). It is billed per minute and needs a paid
     plan for the organisation. Chromium needs `--use-angle=vulkan` or `--use-gl=egl` and the NVIDIA driver. Its
     figures are not the Mac's: set its `limit` set from its own runs.
2. **One machine, one job at a time.** Give the runner a label (for example `gpu`) and run only `ci / perf` on it. A
   second job on the same machine makes the figures noisy.
3. **The workflow.** In `.github/workflows/ci.yml`, a `perf-gpu` job with `runs-on: [self-hosted, gpu]` that runs
   `bun run perf -- --check --profile desktop --runs 3 --no-repeat --world-url "$WORLD"` (no `--ci`, not headless). Keep
   the `ci / perf` job on the hosted runner for the figures that it holds today. Make `perf-gpu` a required check only
   after ten runs on main pass in a row.
4. **The limits.** Set the `limit` set from the median of those ten runs plus 20 %. Keep the `target` set as it is.
5. **Security.** A self-hosted runner runs the code of every pull request. Run `perf-gpu` only on pull requests from
   branches of this repository (`if: github.event.pull_request.head.repo.full_name == github.repository`), never on
   forks.

Until then, run `bun run perf -- --check --profile desktop` on a quiet machine before you merge a change to the game,
and put the table in the pull request.
