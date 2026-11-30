import { hash2 } from './meta.ts';

interface Anchor { type: string; x: number; y: number; z: number; rotY: number; scale: number }
export interface Placed { type: string; x: number; y: number; z: number; rotY: number; scale: number }

/** A point in a prop's own frame (x along it, z out of its front) in tile coordinates: local +Z is (sin rotY, cos rotY). */
function at(p: Anchor, dx: number, dz: number): { x: number; z: number } {
  const c = Math.cos(p.rotY), s = Math.sin(p.rotY), k = p.scale;
  return { x: p.x + dx * k * c + dz * k * s, z: p.z - dx * k * s + dz * k * c };
}

/**
 * The little pieces that stand with the street's props, derived from the tile's own props (so they always stand where
 * the tile already has a shopfront, a pole or a tree): a pot of marigolds beside an awning, crates by a shutter, tufts
 * at the foot of a pole or a tree, a bin by a rubbish pile. Deterministic: the same tile always gets the same set. This
 * is what makes a frame a model world of groups of different pieces rather than single props on a plain.
 */
export function dressFor(props: readonly Anchor[]): Placed[] {
  const out: Placed[] = [];
  const put = (type: string, p: Anchor, dx: number, dz: number, scale = 1, rot = p.rotY) => {
    const q = at({ ...p, scale: 1 }, dx, dz);
    out.push({ type, x: q.x, y: p.y, z: q.z, rotY: rot, scale: scale * (0.88 + 0.24 * hash2(q.x, q.z, 50)) });
  };
  for (const p of props) {
    const h = hash2(p.x, p.z, 11), h2 = hash2(p.x, p.z, 12), side = h > 0.5 ? 1 : -1;
    switch (p.type) {
      case 'awning': put('planter', p, side * 1.45 * p.scale, 0.7); put('tuft', p, -side * 1.5 * p.scale, 0.45, 0.7); if (h2 < 0.5) put('crates', p, -side * 2.4 * p.scale, 0.5); put('tuft', p, side * 3.0 * p.scale, 0.4, 0.8); break;
      case 'shutter': put(h2 < 0.6 ? 'crates' : 'bin', p, side * 1.6 * p.scale, 0.55); put('tuft', p, -side * 1.5 * p.scale, 0.4, 0.7); if (h2 > 0.5) put('planter', p, side * 3.1 * p.scale, 0.5); break;
      case 'sign': put('tuft', p, side * 1.1, 0.3, 0.7); if (h2 < 0.65) put('planter', p, -side * 1.2, 0.4); break;
      case 'parked_bike': put('tuft', p, side * 1.5, 0.3, 0.7); put('tuft', p, -side * 1.7, 0.5, 0.7); break;
      case 'vendor_cart': put('crates', p, 1.5, -0.5, 0.9, p.rotY + 0.5); put('planter', p, -1.6, 0.4); put('tuft', p, 0.3, -1.3, 0.8); break;
      case 'shrine': put('planter', p, -1.3, 0.5); put('planter', p, 1.3, 0.5); put('tuft', p, 0, 1.2, 0.7); break;
      case 'rubbish_pile': put('bin', p, side * 1.2, 0.2); put('tuft', p, -side * 1.3, 0.3, 0.7); break;
      case 'tree': {
        for (let i = 0; i < 4; i++) { const a = hash2(p.x, p.z, 20 + i) * Math.PI * 2, r = (1.9 + hash2(p.x, p.z, 30 + i) * 1.4) * p.scale; out.push({ type: i === 2 && h2 < 0.5 ? 'planter' : 'tuft', x: p.x + Math.cos(a) * r, y: p.y, z: p.z + Math.sin(a) * r, rotY: a, scale: 0.8 }); }
        break;
      }
      case 'streetlight': case 'powerpole': case 'transformer': {
        const n = h2 < 0.5 ? 4 : 3;
        for (let i = 0; i < n; i++) { const a = hash2(p.x, p.z, 40 + i) * Math.PI * 2; out.push({ type: 'tuft', x: p.x + Math.cos(a) * (0.8 + 0.3 * i), y: p.y, z: p.z + Math.sin(a) * (0.8 + 0.3 * i), rotY: a, scale: 0.7 }); }
        break;
      }
      default: break;
    }
  }
  return out;
}
