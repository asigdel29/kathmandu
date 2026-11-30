/**
 * `?props`: every street piece, every variant, laid out in rows on the printed page under the spec's light and lens, on
 * the same capture hook as the game. The material check for the props: look at a row with `look(x, z, dist)`.
 */
import * as THREE from 'three';
import type { Prop } from '@ktm/schema';
import { dioramaPosition, DIORAMA_FOV_DEG, FAR_M, NEAR_M, PITCH_DEFAULT_DEG } from '../camera/FollowCamera.ts';
import type { Config } from '../config.ts';
import { PropsRenderer } from '../world/PropsRenderer.ts';
import { KIND_META, RENDERED, type PropType } from '../world/propPlacement.ts';
import { countCards, type PaperHook } from './hook.ts';
import { PaperLook } from './look.ts';
import { paperMaterial } from './lib/paperkit-3d.js';
import { PALETTE } from './palette.ts';

/** Rows of the sheet, one per prop type, in this order; the z of a row is `-ROW_M * index`. */
export const ROW_M = 11;
export const SHEET_TYPES: PropType[] = ['tree', 'streetlight', 'powerpole', 'transformer', 'water_tank', 'rebar', 'rooftop_clutter', 'parapet_pots', 'awning', 'sign', 'shutter', 'billboard', 'banner', 'shrine', 'prayer_flags', 'vendor_cart', 'parked_bike', 'rubbish_pile', 'puddle'];

export interface SheetPlan { props: Prop[]; variants: number[]; rows: { type: PropType; z: number; x0: number; x1: number }[] }

/** Where every variant of every kind stands (pure, tested): a row per type (a row per species for trees), variants left to right. */
export function planSheet(types: readonly PropType[] = SHEET_TYPES): SheetPlan {
  const props: Prop[] = [], variants: number[] = [], rows: SheetPlan['rows'] = [];
  const lines: { type: PropType; vs: number[] }[] = [];
  for (const type of types.filter((t) => RENDERED.has(t))) {
    const n = KIND_META[type]!.variants;
    if (type === 'tree') for (let s = 0; s < n / 5; s++) lines.push({ type, vs: [0, 1, 2, 3, 4].map((k) => s * 5 + k) });
    else lines.push({ type, vs: Array.from({ length: n }, (_, v) => v) });
  }
  lines.forEach(({ type, vs }, row) => {
    const gap = Math.max(2.2, KIND_META[type]!.width * 1.15) + (type === 'tree' ? 0.8 : 0), z = -ROW_M * row;
    vs.forEach((v, i) => { props.push({ type, x: i * gap, y: 0, z, rotY: 0, scale: 1 } as Prop); variants.push(v); });
    rows.push({ type, z, x0: 0, x1: (vs.length - 1) * gap });
  });
  return { props, variants, rows };
}

export async function runPropsSheet(config: Config): Promise<void> {
  const T0 = performance.now();
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(DIORAMA_FOV_DEG, innerWidth / innerHeight, NEAR_M, FAR_M);
  const look = new PaperLook(scene, camera, { diagKey: config.diagKey });
  document.body.appendChild(look.renderer.domElement);
  addEventListener('resize', () => look.setSize(innerWidth, innerHeight));
  const page = new THREE.Mesh(new THREE.PlaneGeometry(900, 900), paperMaterial({ color: PALETTE.groundLight, map: look.paper?.map ?? null, normalMap: look.paper?.normalMap ?? null, normalScale: 0.3 }));
  page.rotation.x = -Math.PI / 2; page.receiveShadow = true; page.name = 'terrain';
  scene.add(page);
  const props = new PropsRenderer(scene, look.materials, camera);
  const plan = planSheet();
  props.addSet('sheet', { x: 0, z: 0 }, plan.props, plan.variants);
  const focus = new THREE.Vector3(8, 1.2, 0);
  const yaw = 0;
  let dist = 24;
  const place = () => { dioramaPosition(focus, yaw, PITCH_DEFAULT_DEG, dist, camera.position); camera.lookAt(focus); look.follow(yaw, focus); };
  place();
  look.setTime(new URLSearchParams(location.search).has('t') ? config.timeOfDay : 12, config.mood);

  let time = 0, auto = true, last = performance.now();
  const stepOnce = (dt: number) => { time += dt; props.update(dt, focus); };
  const render = () => look.render(time, focus);
  const restart = () => { time = 0; props.restart(focus); };
  restart();
  const hook: PaperHook = {
    restart,
    step(sec: number, fps = 60) { auto = false; const n = Math.max(1, Math.round(sec * fps)); for (let i = 0; i < n; i++) stepOnce(sec / n); render(); return time; },
    resume() { last = performance.now(); auto = true; },
    cards: () => countCards(scene, camera, (o) => o.name === 'terrain'),
    clips: () => [],
    walkPath: (pts) => ({ reached: 0, of: pts.length, stuck: true, blockedBy: 'the props sheet has no hero', heroPos: [0, 0, 0] }),
    look: (x: number, z: number, d = 24, y = 1.2) => { focus.set(x, y, z); dist = d; place(); },
    heroPos: new THREE.Vector3(),
    get time() { return time; },
    ready: true, buildMs: 0, pieces: plan.props.length, hasHero: false,
    frame: { w: innerWidth, h: innerHeight, fovY: camera.fov, aspect: camera.aspect },
    look_: look, scene, camera, post: look.post, props, plan,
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
