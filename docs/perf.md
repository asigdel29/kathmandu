# Performance and browser checks

This page records measured results for the release (#213). `README.md` (Measuring speed) explains `bun run perf`
and the budgets.

## Release smoke: Chrome, Safari and Firefox

`bun run smoke` opens the two pages of the release checklist in Chromium, WebKit (the engine of Safari) and Firefox
(Playwright). For each page it waits for the game (`window.__ktmReady`), steps one frame, and reads the frame back.
A page passes when it has no page error, the frame shows a picture (the spread of its luma is 0.01 or more, and it is
not all black or all white), and the game clock is within 30 minutes of the time in the link.

| Page | Link |
|---|---|
| tile | `/?tile=x14_y17&t=12:00&weather=clear&date=2026-02-01&tihar=0` |
| night | `/?view=iso&t=20:00&weather=clear&date=2026-02-01&tihar=0` |

The tile page pins noon: without `t`, the game runs on the real time of Kathmandu. Both pages pin the weather and the
date, so a run does not wait on the live feed.

```sh
bunx playwright install chromium webkit firefox                  # once
bun run smoke                                                    # all three, against a dev server on port 5186
bun run smoke -- --project webkit                                # one browser
KTM_SMOKE_BASE=https://kathmandu-9av.pages.dev bun run smoke     # the deployed app
KTM_SMOKE_MANIFEST=dist/world/manifest.json bun run smoke        # the manifest that you will publish
bun apps/game/smoke/report.ts                                    # the table below, from dist/smoke/*.json
```

Each run writes `dist/smoke/<browser>-<page>.png` and `.json`. The test is `apps/game/smoke/release.spec.ts`.
The browsers run headless on one worker. On a loaded machine, "Ready" is mostly the machine, not the game.

### Results

Run on 2026-12-22, main at `3f06918`, dev server with the published world, macOS (Apple silicon), headless, one
worker. Chromium ran at a load average above 100; WebKit and Firefox ran at about 25. WebKit uses the Desktop Safari
profile (device pixel ratio 2).

| Browser | Page | Ready (s) | Luma mean | Luma spread | Clock | Page errors | Result |
|---|---|---|---|---|---|---|---|
| chromium 159.0.8154.6 | `/?tile=x14_y17&t=12:00&weather=clear&date=2026-02-01&tihar=0` | 110.5 | 0.52 | 0.18 | 12:06 | 0 | pass |
| chromium 159.0.8154.6 | `/?view=iso&t=20:00&weather=clear&date=2026-02-01&tihar=0` | 66.0 | 0.24 | 0.11 | 20:11 | 0 | pass |
| firefox 159.0 | `/?tile=x14_y17&t=12:00&weather=clear&date=2026-02-01&tihar=0` | 17.0 | 0.52 | 0.18 | 12:01 | 0 | pass |
| firefox 159.0 | `/?view=iso&t=20:00&weather=clear&date=2026-02-01&tihar=0` | 16.8 | 0.24 | 0.11 | 20:01 | 0 | pass |
| webkit 27.2 | `/?tile=x14_y17&t=12:00&weather=clear&date=2026-02-01&tihar=0` | 23.9 | 0.53 | 0.18 | 12:09 | 0 | pass |
| webkit 27.2 | `/?view=iso&t=20:00&weather=clear&date=2026-02-01&tihar=0` | 20.6 | 0.24 | 0.13 | 20:08 | 0 | pass |

The three engines draw the same frame: the luma figures agree to 0.02. This run is against the dev server, not the
deployed app. After the deploy, run it again with `KTM_SMOKE_BASE=https://kathmandu-9av.pages.dev` and replace the rows.
