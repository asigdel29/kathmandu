// Tests for the command line of the trailer render and its ffmpeg command.
import { describe, expect, it } from 'vitest';
import { USAGE, ffmpegArgs, frameTimes, parseArgs } from './args.ts';

describe('parseArgs', () => {
  it('films the whole path at 30 fps in 1920x1080 by default', () => {
    expect(parseArgs([])).toEqual({ base: 'http://localhost:5186', fps: 30, width: 1920, height: 1080, out: 'dist/trailer', from: 0, to: 60, every: 1, video: true, prewarm: true, headed: false });
  });
  it('reads every option', () => {
    const a = parseArgs(['--base', 'https://example.org/', '--fps', '24', '--size', '1280x720', '--out', 'x', '--from', '10', '--to', '20', '--every', '5', '--no-video', '--no-prewarm', '--headed']);
    expect(a).toEqual({ base: 'https://example.org', fps: 24, width: 1280, height: 720, out: 'x', from: 10, to: 20, every: 5, video: false, prewarm: false, headed: true });
  });
  it('refuses an unknown option, an odd size, a bad number and an empty span', () => {
    for (const argv of [['--nope'], ['--size', '1921x1080'], ['--size', 'big'], ['--fps', '0'], ['--fps'], ['--from', '30', '--to', '20'], ['--to', '61']]) {
      expect(() => parseArgs(argv), argv.join(' ')).toThrow(USAGE);
    }
  });
});

describe('frameTimes', () => {
  it('gives one time per frame, both ends included', () => {
    expect(frameTimes({ fps: 30, from: 0, to: 60, every: 1 })).toHaveLength(1801);
    expect(frameTimes({ fps: 2, from: 1, to: 3, every: 1 })).toEqual([1, 1.5, 2, 2.5, 3]);
  });
  it('keeps every n-th frame for a preview', () => {
    expect(frameTimes({ fps: 10, from: 0, to: 1, every: 5 })).toEqual([0, 0.5, 1]);
  });
});

describe('ffmpegArgs', () => {
  it('joins numbered PNG frames into an H.264 MP4 that every player opens', () => {
    const args = ffmpegArgs('dist/trailer/frames', 30, 'dist/trailer/trailer.mp4');
    expect(args.join(' ')).toContain('-framerate 30 -i dist/trailer/frames/%05d.png');
    expect(args).toEqual(expect.arrayContaining(['libx264', 'yuv420p', '+faststart']));
    expect(args.at(-1)).toBe('dist/trailer/trailer.mp4');
  });
});
