/**
 * A crash, end to end: the taxi drives off under `autodrive=1` on the capture hook's fixed clock and hits the first wall in
 * its way. The game finds one impact (a sudden loss of speed between two physics steps), the sound state counts one, and the
 * offline render of the same run has the knock in it: the paper stem is loud just after the hit.
 */
import { expect, test } from '@playwright/test';

interface AudioState { impacts: number; impact: number; knocks: number }
interface KtmWindow {
  __ktmReady?: boolean;
  /** The chase camera's trauma just after each impact (a listener of the test's, after the game's own). */
  __shakeSeen?: number[];
  __ktmDebug?: { speed: number; driving: string | null; audio?: AudioState; impacts?: number };
  __ktm?: { follow: { trauma: number }; impacts: { count: number; last?: { strength: number; t: number }; on(fn: () => void): () => void }; vehicles: { occupied: boolean; group: { position: { x: number; z: number } } }[] };
  __papercraft?: {
    restart(): void; step(sec: number): number; resume(): void; time: number;
    renderAudio(seconds: number, o?: { from?: number }): Promise<{ sampleRate: number; knocks: { t: number; strength: number }[]; paperWavB64: string | null }>;
  };
}

// the game starts slowly on a software renderer
test.setTimeout(360_000);
/** How long the game may take to stand, ms (`KTM_E2E_READY_MS` raises it on a busy machine). */
const READY_MS = Number(process.env.KTM_E2E_READY_MS ?? 240_000);
// Ambient traffic and people stay off: the only thing the taxi can hit is the fixture tile's one building (x -6454..-6434,
// z -1002..-987). A start with x and z faces the tile's centre (-6154, -702): 45 m out from the building on that line, the
// taxi drives straight into it.
const START = '/?tile=x14_y17&x=-6476&z=-1026.5&vehicle=taxi&autodrive=1&traffic=0&peds=0&weather=clear';

/** The mono samples of a 16-bit WAV (the first channel). */
function wavSamples(b64: string): { sr: number; x: Float32Array } {
  const buf = Buffer.from(b64, 'base64');
  const ch = buf.readUInt16LE(22), sr = buf.readUInt32LE(24);
  let off = 12;
  while (buf.toString('ascii', off, off + 4) !== 'data') off += 8 + buf.readUInt32LE(off + 4);
  const n = buf.readUInt32LE(off + 4) / 2 / ch, x = new Float32Array(n);
  for (let i = 0; i < n; i++) x[i] = buf.readInt16LE(off + 8 + i * 2 * ch) / 32768;
  return { sr, x };
}
const peak = (x: Float32Array, a: number, b: number): number => { let p = 0; for (let i = Math.max(0, a); i < Math.min(x.length, b); i++) p = Math.max(p, Math.abs(x[i]!)); return p; };

test('a crash into a wall is one impact, heard as a knock in the offline render of the run', async ({ page }) => {
  const errors: Error[] = [];
  page.on('pageerror', (e) => { errors.push(e); });
  await page.goto(START);
  await page.waitForFunction(() => {
    const w = window as unknown as KtmWindow;
    return w.__ktmReady === true || document.getElementById('hud')?.textContent?.startsWith('error:');
  }, null, { timeout: READY_MS });
  const hud = await page.locator('#hud').textContent();
  expect(hud?.startsWith('error:') ? hud : '', 'hud reports an error').toBe('');
  await page.waitForFunction(() => (window as unknown as KtmWindow).__ktmDebug?.audio !== undefined && (window as unknown as KtmWindow).__ktm?.impacts !== undefined);

  // On the fixed clock from the start: full throttle, then the wall. A quarter second a call, so a slow runner gives the page back between calls.
  const log: string[] = [];
  let hitAt: number | undefined;
  // The live loop may have driven into the wall already while the page stood up: the run on the fixed clock counts from its restart.
  const base = await page.evaluate(() => {
    const w = window as unknown as KtmWindow;
    w.__papercraft!.restart();
    w.__shakeSeen = [];
    w.__ktm!.impacts.on(() => { w.__shakeSeen!.push(w.__ktm!.follow.trauma); });
    return { bus: w.__ktm!.impacts.count, audio: w.__ktmDebug!.audio!.impacts };
  });
  for (let i = 0; i < 60 && hitAt === undefined; i++) {
    const s = await page.evaluate(() => {
      const w = window as unknown as KtmWindow;
      const t = w.__papercraft!.step(0.25);
      const car = w.__ktm!.vehicles.find((v) => v.occupied)?.group.position;
      return { t, speed: w.__ktmDebug!.speed, impacts: w.__ktm!.impacts.count, last: w.__ktm!.impacts.last, x: car?.x, z: car?.z };
    });
    log.push(`t=${s.t.toFixed(2)} v=${s.speed.toFixed(2)} at ${s.x?.toFixed(1)},${s.z?.toFixed(1)} impacts=${s.impacts}`);
    if (s.impacts > base.bus) hitAt = s.last!.t;
  }
  console.log(log.join('\n'));
  expect(hitAt, 'the taxi hit something').toBeDefined();
  // a second and a half more: it stands at the wall, and the bounces are not more impacts
  await page.evaluate(() => { (window as unknown as KtmWindow).__papercraft!.step(1.5); });
  const after = await page.evaluate(() => {
    const w = window as unknown as KtmWindow;
    return { bus: w.__ktm!.impacts.count, strength: w.__ktm!.impacts.last!.strength, audio: w.__ktmDebug!.audio! };
  });
  console.log(`impact at t=${hitAt!.toFixed(3)} s, strength ${after.strength.toFixed(2)}, audio ${JSON.stringify(after.audio)}`);
  expect(after.bus - base.bus, 'one impact event').toBe(1);
  expect(after.audio.impacts - base.audio, 'one impact in the audio state').toBe(1);
  expect(after.audio.impact).toBeCloseTo(after.strength, 5);
  expect(after.strength).toBeGreaterThan(0);
  // the chase camera shakes: the impact's strength is in its trauma at once (after a restart it starts from none)
  const shake = await page.evaluate(() => (window as unknown as KtmWindow).__shakeSeen!);
  expect(shake.length, 'one trauma reading').toBe(1);
  expect(shake[0]!, 'the camera trauma just after the impact').toBeCloseTo(Math.min(1, after.strength), 5);

  // The offline render of the same run: the knock is logged, and the paper stem is louder just after the hit than once the taxi stands.
  const from = Math.max(0, hitAt! - 1);
  const stems = await page.evaluate((f) => (window as unknown as KtmWindow).__papercraft!.renderAudio(2.5, { from: f }), from);
  expect(stems.knocks.length, 'one knock in the window').toBe(1);
  expect(stems.knocks[0]!.strength).toBeCloseTo(after.strength, 5);
  expect(stems.paperWavB64).not.toBeNull();
  const { sr, x } = wavSamples(stems.paperWavB64!);
  const k = Math.round(stems.knocks[0]!.t * sr);
  const hit = peak(x, k, k + Math.round(0.15 * sr)), still = peak(x, k + Math.round(1.0 * sr), k + Math.round(1.4 * sr));
  console.log(`paper stem peak: ${hit.toFixed(4)} just after the knock, ${still.toFixed(4)} a second later`);
  expect(hit, 'the knock sounds in the offline render').toBeGreaterThan(0.01);
  expect(hit).toBeGreaterThan(3 * still);
  await page.evaluate(() => { (window as unknown as KtmWindow).__papercraft!.resume(); });
  expect(errors, 'page errors').toEqual([]);
});
