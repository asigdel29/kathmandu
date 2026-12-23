# The trailer

`bun run trailer` films the 60-second trailer of the release (#213): a camera path from Kathmandu Durbar Square
(Hanuman Dhoka) west over the Bishnumati to Swayambhunath, at sunset. The repository keeps the tooling only. The video
goes to `dist/trailer/` and is not committed.

## Make the video

1. Serve the game. Use the dev server or a preview of a build:

   ```sh
   VITE_WORLD_BASE_URL=https://pub-df2d6eb6805a419e86048072c49bc1c8.r2.dev/ bun run dev -- --port 5186
   ```

2. Film it:

   ```sh
   bun run trailer                                  # 1,801 frames at 30 fps, 1920x1080, then trailer.mp4
   bun run trailer -- --to 10 --every 10 --size 960x540   # a fast preview of the first 10 s
   bun run trailer -- --base https://kathmandu-9av.pages.dev   # the deployed game
   ```

The frames go to `dist/trailer/frames/00000.png` and on. With `ffmpeg` on the `PATH`, the script joins them into
`dist/trailer/trailer.mp4` (H.264, yuv420p, `+faststart`). Without `ffmpeg`, it prints the command to run.

Run it on a quiet machine. Each frame waits for the tiles of its view, and a full render takes many minutes.

## How it works

- `path.ts`: the keys of the camera path (Explore views: a ground point, a distance, a tilt, a heading) and a
  smooth spline through them. The clock runs from 35 minutes before the sunset to 10 minutes after it, so the sun sets
  while the camera reaches Swayambhunath.
- `render.ts`: opens the game in Chromium with `?capture` (no overlays, every part loaded first), a clear sky and a
  fixed date (`date=2026-02-01`). It visits the path once, so the tiles are in the cache. Then, for each frame, it sets
  the Explore view and the clock, steps the game one frame on its fixed clock (`window.__papercraft.step`), waits for
  the tiles of the view, and saves a screenshot.
- `args.ts`: the options and the ffmpeg command.

Change the film in `path.ts`: move a key, or add one. `path.test.ts` holds the length, the ends, the smoothness
and the limits of the Explore camera.

## Options

| Option | Default | Meaning |
|---|---|---|
| `--base <url>` | `http://localhost:5186` | The game to film |
| `--fps <n>` | 30 | Frames per second of the video |
| `--size <w>x<h>` | 1920x1080 | The frame size; both sides even |
| `--out <dir>` | `dist/trailer` | The folder for `frames/` and `trailer.mp4` |
| `--from <s>`, `--to <s>` | 0, 60 | Film one part of the path |
| `--every <n>` | 1 | Keep every n-th frame: a fast preview |
| `--no-video` | | Keep the frames, do not run ffmpeg |
| `--no-prewarm` | | Do not visit the path before filming |
| `--headed` | | Show the browser window |
