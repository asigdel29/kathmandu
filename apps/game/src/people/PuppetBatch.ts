import * as THREE from 'three';

/** One kind of puppet, drawn by instancing: an instanced mesh for each of its meshes (the cards on one hinge are one mesh), one instance for each figure standing in the world. */
interface Variant {
  /** The first figure's meshes in the order they are found: every other figure of the kind has the same cards in the same order, sharing their geometry and materials. */
  cards: THREE.Mesh[];
  meshes: THREE.InstancedMesh[];
  figures: THREE.Object3D[];
  /** False while the instanced programs are being linked in the background: the figures are drawn as they were (card by card) until then. */
  ready: boolean;
}

/** A figure is about this tall (m); its shadow reaches this far (m) from its feet at the lowest key light that casts one worth keeping. */
const HEIGHT_M = 2;
const SHADOW_REACH_M = 10;

const _cards = (root: THREE.Object3D): THREE.Mesh[] => {
  const out: THREE.Mesh[] = [];
  root.traverse((o) => { if ((o as THREE.Mesh).isMesh) out.push(o as THREE.Mesh); });
  return out;
};

/**
 * Draws the crowd of paper figures with a handful of instanced meshes instead of a mesh for every card of every figure.
 * A figure's cards are hinged on a rig, so the figure still stands in a scene graph of its own and its hinges are set as
 * before; each frame the world matrix of every card is copied into the instance of its figure. A figure is a puppet's root
 * (see paper/puppet.ts), kept out of the scene while it is drawn this way, so the renderer does not visit its meshes.
 */
export class PuppetBatch {
  private readonly variants = new Map<string, Variant>();
  /** Links the programs of an instanced mesh in the background before it is first drawn. */
  precompile?: (o: THREE.Object3D) => Promise<void>;
  /** What sets a figure's hinges for the frame, by its root: called for a figure that is about to be drawn, and for no other. */
  private readonly poses = new WeakMap<THREE.Object3D, () => void>();
  /** Drawn instances in the last sync. */
  drawn = 0;
  private readonly ball = new THREE.Sphere();

  constructor(private readonly scene: THREE.Object3D, private readonly capacity: number) {}

  /** A figure of `key` has been given to a person. It is drawn from the next `sync`. `pose` sets its hinges for the frame: `sync` calls it for the figures it draws. */
  add(key: string, root: THREE.Object3D, pose?: () => void): void {
    if (pose) this.poses.set(root, pose);
    let v = this.variants.get(key);
    if (!v) { v = this.make(root); this.variants.set(key, v); }
    if (!v.figures.includes(root)) v.figures.push(root);
  }

  /** The figure goes back to the pool: it is no longer drawn. */
  remove(key: string, root: THREE.Object3D): void {
    const v = this.variants.get(key);
    if (!v) return;
    const i = v.figures.indexOf(root);
    if (i >= 0) v.figures.splice(i, 1);
    root.removeFromParent();
  }

  private make(first: THREE.Object3D): Variant {
    const cards = _cards(first);
    const meshes = cards.map((c) => {
      const m = new THREE.InstancedMesh(c.geometry, c.material, this.capacity);
      m.name = `crowd ${c.name}`; m.count = 0; m.visible = false;
      m.castShadow = c.castShadow; m.receiveShadow = c.receiveShadow; m.frustumCulled = false;
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      this.scene.add(m);
      return m;
    });
    const v: Variant = { cards, meshes, figures: [], ready: false };
    const link = this.precompile ? this.precompile(this.stand(v)) : Promise.resolve();
    void link.then(() => { v.ready = true; }, () => { v.ready = true; });
    return v;
  }

  /** The instanced meshes under one parent, with an instance each, for the programs to be linked against. */
  private stand(v: Variant): THREE.Object3D {
    const g = new THREE.Group();
    for (const m of v.meshes) { const c = new THREE.InstancedMesh(m.geometry, m.material, 1); c.castShadow = m.castShadow; c.receiveShadow = m.receiveShadow; c.frustumCulled = false; g.add(c); }
    return g;
  }

  /**
   * Once per frame, after the figures are posed: the figures of a variant that is ready are written into its instances, the rest stand in the
   * scene card by card. With a `frustum` only the figures in view are written (a figure out of view, whose shadow cannot fall into view either,
   * is neither posed nor written), and a kind with none in view is not drawn at all.
   */
  sync(frustum?: THREE.Frustum): void {
    let drawn = 0;
    for (const v of this.variants.values()) {
      if (!v.ready) { for (const f of v.figures) { if (f.parent !== this.scene) this.scene.add(f); this.poses.get(f)?.(); } for (const m of v.meshes) m.visible = false; continue; }
      let n = 0;
      for (let k = 0; k < v.figures.length && n < this.capacity; k++) {
        const f = v.figures[k]!;
        if (f.parent) f.removeFromParent();
        if (frustum) {
          // a figure is a person's height and reach round the point on the ground it stands on, and its shadow falls a few metres from it
          this.ball.center.copy(f.position).y += HEIGHT_M / 2; this.ball.radius = HEIGHT_M / 2 + SHADOW_REACH_M;
          if (!frustum.intersectsSphere(this.ball)) continue;
        }
        this.poses.get(f)?.();
        f.updateMatrixWorld(true);
        const cards = _cardsOf(f, v.cards.length);
        for (let i = 0; i < cards.length; i++) (v.meshes[i]!.instanceMatrix.array as Float32Array).set(cards[i]!.matrixWorld.elements, n * 16);
        n++;
      }
      for (const m of v.meshes) { m.count = n; m.visible = n > 0; m.instanceMatrix.needsUpdate = true; }
      drawn += n;
    }
    this.drawn = drawn;
  }

  dispose(): void {
    for (const v of this.variants.values()) for (const m of v.meshes) { m.removeFromParent(); m.dispose(); }
    this.variants.clear();
  }
}

const _byRoot = new WeakMap<THREE.Object3D, THREE.Mesh[]>();
/** The cards of a figure, found once (a figure's cards never change). */
function _cardsOf(root: THREE.Object3D, expect: number): THREE.Mesh[] {
  let c = _byRoot.get(root);
  if (!c) { c = _cards(root); _byRoot.set(root, c); }
  return c.length === expect ? c : c.slice(0, expect);
}
