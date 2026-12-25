/**
 * The compact manifest (`manifest.v2.json`, docs/contracts.md): the same facts as `manifest.json` in fewer bytes, because
 * the first frame of a player's visit waits for it. The tiles' hashes are most of that file, so here they are one block of
 * bytes and the other tile fields are columns. The pipeline packs it and the game unpacks it, so this file has no schema
 * library.
 */
import type { Manifest } from './tile.ts';

type Tile = Manifest['tiles'][keyof Manifest['tiles']];

/** `manifest.v2.json`: the manifest, with its tiles as columns in the order of `ids`. */
export type CompactManifest = Omit<Manifest, 'version' | 'tiles'> & {
  version: 2;
  /**
   * SHA-256 (hex) of the bytes of the `manifest.json` that this file was made from. The publish checks compare it, so that a
   * compact file left from another publish is seen; the game does not read it.
   */
  of: string;
  tiles: {
    /** Tile ids, joined by spaces. */
    ids: string;
    zones: string[];
    /** One digit for each tile: its place in `zones`. */
    zone: string;
    /** One digit for each tile: 1 for content, 0 for terrain. */
    kind: string;
    buildings: number[];
    /** Base64 of 64 bytes for each tile: the hash, then the LOD-1 hash (all zeros when the tile has no variant). */
    hashes: string;
  };
};

const BYTES = 32;
const NONE = '0'.repeat(BYTES * 2);

const binary = (hex: string): string => hex.replace(/../g, (two) => String.fromCharCode(parseInt(two, 16)));
const hexAt = (s: string, at: number): string => Array.from({ length: BYTES }, (_, i) => s.charCodeAt(at + i).toString(16).padStart(2, '0')).join('');

/** The manifest of a compact file. Throws when the value is not one, so that the caller can read `manifest.json` instead. */
export function unpackManifest(raw: unknown): Manifest {
  const m = raw as CompactManifest | null;
  const t = m?.version === 2 ? m.tiles : undefined;
  if (!t || typeof t.ids !== 'string' || !Array.isArray(t.zones) || typeof t.zone !== 'string' || typeof t.kind !== 'string' || !Array.isArray(t.buildings) || typeof t.hashes !== 'string') throw new Error('manifest: not a compact manifest');
  const ids = t.ids ? t.ids.split(' ') : [];
  const hashes = atob(t.hashes);
  if (t.zone.length !== ids.length || t.kind.length !== ids.length || t.buildings.length !== ids.length || hashes.length !== ids.length * BYTES * 2) throw new Error('manifest: compact columns of different lengths');
  const tiles: Record<string, Tile> = {};
  ids.forEach((id, i) => {
    const zone = t.zones[Number(t.zone[i])] as Tile['zone'] | undefined;
    if (!zone) throw new Error(`manifest: compact tile ${id} has no zone`);
    const at = i * BYTES * 2, lod1 = hexAt(hashes, at + BYTES);
    tiles[id] = { hash: hexAt(hashes, at), kind: t.kind[i] === '1' ? 'content' : 'terrain', zone, buildings: t.buildings[i]!, ...(lod1 === NONE ? {} : { lod1 }) };
  });
  const { of: _of, ...rest } = m!;
  return { ...rest, version: 1, tiles } as Manifest;
}

/** The compact file of a manifest, naming the hash `of` its `manifest.json`. Throws when unpacking would not give the manifest back, so that nothing is published so. */
export function packManifest(m: Manifest, of: string): CompactManifest {
  const list = Object.entries(m.tiles) as [string, Tile][];
  const zones = [...new Set(list.map(([, t]) => t.zone))];
  if (zones.length > 10) throw new Error('manifest: more zones than one digit can name');
  const out: CompactManifest = {
    ...m,
    version: 2,
    of,
    tiles: {
      ids: list.map(([id]) => id).join(' '),
      zones,
      zone: list.map(([, t]) => zones.indexOf(t.zone)).join(''),
      kind: list.map(([, t]) => (t.kind === 'content' ? '1' : '0')).join(''),
      buildings: list.map(([, t]) => t.buildings),
      hashes: btoa(list.map(([, t]) => binary(t.hash) + binary(t.lod1 ?? NONE)).join('')),
    },
  };
  const back = unpackManifest(out).tiles as Record<string, Tile>;
  for (const [id, t] of list) {
    const b = back[id]!, keys = new Set([...Object.keys(t), ...Object.keys(b)]) as Set<keyof Tile>;
    for (const k of keys) if (t[k] !== b[k]) throw new Error(`manifest: the compact file would not keep tiles.${id}.${k}`);
  }
  return out;
}
