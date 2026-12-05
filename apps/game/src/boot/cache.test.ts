import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { IMMUTABLE, isImmutable, keepable } from './cache.ts';

const HASH = 'a'.repeat(64);

describe('what the cache keeps', () => {
  it('keeps the code, the tiles and the heroes, by their names', () => {
    expect(isImmutable('https://h.example/assets/index-C2C16sc0.js')).toBe(true);
    expect(isImmutable('https://h.example/assets/index-S16AFmEf.css')).toBe(true);
    expect(isImmutable(`https://b.example/tiles/x14_y17/${HASH}/buildings.glb`)).toBe(true);
    expect(isImmutable(`https://b.example/tiles/x14_y17/${HASH}/lod1/buildings.glb`)).toBe(true);
    expect(isImmutable(`https://b.example/heroes/boudhanath/${HASH}/model.glb`)).toBe(true);
  });
  it('leaves the page, the manifest, the sound, the range and the API to the network', () => {
    expect(isImmutable('https://h.example/')).toBe(false);
    expect(isImmutable('https://b.example/manifest.json')).toBe(false);
    expect(isImmutable('https://h.example/audio/horn.mp3')).toBe(false);
    expect(isImmutable('https://b.example/data/v1/range/range.bin.gz')).toBe(false);
    expect(isImmutable('https://h.example/api/flights')).toBe(false);
    expect(isImmutable('https://h.example/sw.js')).toBe(false);
    expect(isImmutable('https://b.example/tiles/x14_y17/not-a-hash/meta.json')).toBe(false);
  });
  it('lists each file the page fetched once', () => {
    const u = `https://b.example/tiles/x14_y17/${HASH}/meta.json`;
    expect(keepable([{ name: u }, { name: u }, { name: 'https://b.example/manifest.json' }])).toEqual([u]);
  });
  it('is the rule the worker follows', () => {
    const sw = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');
    expect(sw).toContain(`const IMMUTABLE = ${IMMUTABLE.toString()};`);
  });
});
