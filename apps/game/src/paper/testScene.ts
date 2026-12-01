/**
 * `?test`: the test card page. No city, no physics: the printed page, the test cards, the spec's light (or `?mood=`,
 * `?diag=key`) and the diorama lens at a close distance, on the same capture hook as the game.
 */
import * as THREE from 'three';
import { dioramaPosition, DIORAMA_FOV_DEG, FAR_M, NEAR_M, PITCH_DEFAULT_DEG } from '../camera/FollowCamera.ts';
import type { Config } from '../config.ts';
import { cardClips } from './lib/paperkit-3d.js';
import { countCards, type PaperHook } from './hook.ts';
import { PaperLook } from './look.ts';
import { buildTestCard } from './testCard.ts';
import type { Hinge } from './testCard.ts';
import { buildLandmarkPage } from './landmarks/testPage.ts';

/** The close test view: the kit's testView (38 units) in metres. */
export const TEST_DIST_M = 11;
/** The test page's default time of day: noon, the day mood. */
export const TEST_HOURS = 12;

export async function runTestCard(config: Config): Promise<void> {
  const T0 = performance.now();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(DIORAMA_FOV_DEG, innerWidth / innerHeight, NEAR_M, FAR_M);
  const look = new PaperLook(scene, camera, { diagKey: config.diagKey, exposureScale: config.exposureScale });
  look.worldKey = false; // the material check keeps its camera-relative key
  document.body.appendChild(look.renderer.domElement);
  addEventListener('resize', () => look.setSize(innerWidth, innerHeight));
  const lmSlug = new URLSearchParams(location.search).get('landmark');
  let hinges: Hinge[] = [], focus: THREE.Vector3;
  if (lmSlug) {
    const page = buildLandmarkPage(scene, look.paper, lmSlug);
    focus = page.focus;
    const qq = new URLSearchParams(location.search);
    if (qq.has('fx')) focus.set(Number(qq.get('fx')), Number(qq.get('fy') ?? 3), Number(qq.get('fz') ?? 0));
    console.log('landmark', lmSlug, JSON.stringify({ height: page.hero.height, stats: page.hero.stats }));
  } else ({ hinges, focus } = buildTestCard(scene, look.paper));
  const yaw = new URLSearchParams(location.search).has('yaw') ? Number(new URLSearchParams(location.search).get('yaw')) * Math.PI / 180 : 0;
  const testDist = new URLSearchParams(location.search).has('dist') ? Number(new URLSearchParams(location.search).get('dist')) : lmSlug ? 36 : TEST_DIST_M;
  dioramaPosition(focus, yaw, PITCH_DEFAULT_DEG, testDist, camera.position);
  camera.lookAt(focus);
  // The material check runs under the spec's day light unless the URL names a time (`t=`) or a mood.
  look.setTime(new URLSearchParams(location.search).has('t') ? config.timeOfDay : TEST_HOURS, config.mood);
  look.follow(yaw, focus);

  let time = 0, auto = true, last = performance.now();
  const stepOnce = (dt: number) => { time += dt; for (const h of hinges) h.update(dt); };
  const render = () => look.render(time, focus);
  const restart = () => { time = 0; hinges.forEach((h, i) => { h.reset(0); h.set(1, 0.15 + i * 0.08); }); };
  restart();
  const hook: PaperHook = {
    restart,
    step(sec: number, fps = 60) { auto = false; const n = Math.max(1, Math.round(sec * fps)); for (let i = 0; i < n; i++) stepOnce(sec / n); render(); return time; },
    resume() { last = performance.now(); auto = true; },
    cards: () => countCards(scene, camera, (o) => (o as THREE.Mesh).geometry?.type === 'PlaneGeometry'),
    clips: () => hinges.flatMap((h) => cardClips(h.group).map((c) => ({ ...c, at: 'standing' }))),
    walkPath: (pts) => ({ reached: 0, of: pts.length, stuck: true, blockedBy: 'the test page has no hero', heroPos: [0, 0, 0] }),
    look: (x, z, dist = TEST_DIST_M, y = 1.1) => { focus.set(x, y, z); dioramaPosition(focus, yaw, PITCH_DEFAULT_DEG, dist, camera.position); camera.lookAt(focus); look.follow(yaw, focus); },
    heroPos: new THREE.Vector3(),
    get time() { return time; },
    ready: true, buildMs: 0, pieces: hinges.length, hasHero: false,
    frame: { w: innerWidth, h: innerHeight, fovY: camera.fov, aspect: camera.aspect },
    look_: look, scene, camera, post: look.post,
  };
  hook.buildMs = Math.round(performance.now() - T0);
  window.__papercraft = hook;
  look.renderer.setAnimationLoop((now) => {
    const dt = Math.min(0.05, Math.max(0, (now - last) / 1000)); last = now;
    if (!auto) return;
    stepOnce(dt);
    render();
  });
}
