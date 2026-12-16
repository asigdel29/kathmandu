/**
 * `shikhara(plan, height)`: a curvilinear stone temple tower as a stepped stack of die-cut layers (each a paper tube of ribbed stone on
 * a plan that narrows along a curve), on an optional podium of stepped squares and arcaded storeys, with an amalaka ring and a gilt
 * kalasha on top and small corner towers. Built in metres, standing on y = 0 at the middle of its plan, front toward +z.
 */
import * as THREE from 'three';
import { crossCard } from '../lib/paperkit-3d.js';
import { countMeshes, prism } from './common.ts';
import { ngon, rectRing, type Pt } from './geometry.ts';
import { finialOutline } from './pagoda.ts';
import { podium } from './podium.ts';
import { arcadeWall, finialPrint, giltLid, pavingLid, ppu, ribWall, ringWall, stoneLid } from './prints.ts';
import type { KitContext, Landmark } from './types.ts';

export interface ShikharaOptions extends KitContext {
  layers?: number; cornerTowers?: number; gilt?: boolean;
  /** Stepped square podium under the temple: `levels` steps each `rise` high, growing by `grow` m per side. */
  podium?: { levels: number; rise: number; grow?: number };
  /** Arcaded storeys between the podium and the tower. */
  storeys?: { count: number; height: number };
}

/** Widths of the layers of a curvilinear tower from the bottom: the plan narrows slowly at first, then quickly toward the amalaka. */
export function shikharaWidths(width: number, layers: number): number[] {
  return Array.from({ length: layers }, (_, i) => width * (1 - 0.8 * Math.pow(i / layers, 1.35)));
}

/** One tower: its layers from y = 0. Returns the group and its top. */
function tower(o: ShikharaOptions, width: number, height: number, layers: number, seedOffset: number, small = false): { group: THREE.Group; top: number } {
  const g = new THREE.Group(), ws = shikharaWidths(width, layers), hl = height / layers;
  ws.forEach((w, i) => {
    const tone = 0.18 * (i / layers) - 0.04;
    const p = prism({ ...o, seed: o.seed + seedOffset + i * 19 }, {
      ring: rectRing(w, w), h: hl * 0.94, roof: 'flat', wall: (L) => ribWall(L, hl * 0.94, tone, i % 4 === 3 ? o.accents[i % 8 < 4 ? 1 : 0]! : null),
      lid: () => stoneLid(), seedOffset: 5, effects: small ? 0 : 1, ppu: small ? 32 : undefined,
    });
    p.position.y = i * hl; p.name = `shikhara-layer-${i}`; g.add(p);
  });
  const wTop = ws[ws.length - 1]!, ah = hl * 1.2;
  const amalaka = prism({ ...o, seed: o.seed + seedOffset + 600 }, { ring: ngon(10, wTop * 0.95), h: ah, roof: 'flat', wall: (L) => ringWall(L, ah, o.accents[0]), lid: () => giltLid(), seedOffset: 6, effects: small ? 0 : 1 });
  amalaka.position.y = height; amalaka.name = 'amalaka'; g.add(amalaka);
  const fh = Math.max(1.2, height * 0.16), fw = Math.max(0.7, fh * 0.34);
  const kalasha = crossCard(finialOutline(fh, fw), { paint: finialPrint(fw, fh, o.accents[1]), paper: o.paper, thickness: o.thickness, edgeWidth: o.thickness * 1.1, seed: o.seed + seedOffset + 700, pxPerUnit: ppu(fw, fh, 64), back: 'mirror', contact: null }) as THREE.Group;
  kalasha.position.y = height + ah + o.thickness; kalasha.rotation.y = 0.5; kalasha.name = 'kalasha'; kalasha.userData.noCollide = true; g.add(kalasha);
  return { group: g, top: height + ah + fh };
}

export function shikhara(plan: Pt[] | { w: number; d?: number }, height: number, o: ShikharaOptions): Landmark {
  const width = Array.isArray(plan) ? Math.max(...plan.map((p) => p[0])) - Math.min(...plan.map((p) => p[0])) : plan.w;
  const group = new THREE.Group(); group.name = 'shikhara';
  const t = o.thickness, layers = o.layers ?? 14;
  let y = 0, w = width;

  // the podium: stepped squares of stone growing outward toward the foot
  let heightAt: Landmark['heightAt'];
  if (o.podium) { const pd = podium(o, w, w, o.podium); group.add(pd.group); y = pd.top; heightAt = pd.heightAt; }
  // arcaded storeys, each a little narrower, each with its own lid
  const st = o.storeys;
  for (let i = 0; st && i < st.count; i++) {
    const side = w * (1 - i * 0.12);
    const p = prism({ ...o, seed: o.seed + 80 + i * 23 }, { ring: rectRing(side, side), h: st.height, roof: 'flat', wall: (L) => arcadeWall(L, st.height, o.accents[i % 2]!, 0.03 * i), lid: () => pavingLid(o.accents[1]), seedOffset: 2 });
    p.position.y = y; p.name = `storey-${i}`; group.add(p); y += st.height + t;
    w = side;
  }

  const main = tower(o, w * 0.86, height, layers, 200);
  main.group.position.y = y; main.group.name = 'tower'; group.add(main.group);
  const nCorner = o.cornerTowers ?? 0;
  for (let i = 0; i < nCorner; i++) {
    const sx = i % 2 ? 1 : -1, sz = i < 2 ? -1 : 1, cw = w * 0.2, ch = height * 0.42;
    const c = tower(o, cw, ch, 8, 1000 + i * 100, true);
    c.group.position.set(sx * w * 0.36, y, sz * w * 0.36); c.group.name = `corner-tower-${i}`; group.add(c.group);
  }
  const total = y + main.top;
  return { group, height: total, stats: { layers, cornerTowers: nCorner, cards: countMeshes(group) }, solids: [{ ring: rectRing(w * 0.86, w * 0.86), height: total }], ...(heightAt ? { heightAt } : {}) };
}
