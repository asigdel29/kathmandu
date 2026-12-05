import { BASE_ELEVATION_M, lonLatToLocal } from '@ktm/geo';
import type { ManifestHero } from '@ktm/schema';
import type { HeightFn } from './heroFrame.ts';

/** Where a hero stands, as pure placement (no paper, no loader): the start of a link that names a hero needs it before the first frame. */
export interface HeroTransform { position: { x: number; y: number; z: number }; rotationY: number; scale: number }

/** Pure placement: x,z = lonLatToLocal(lon, lat); y = (heightAt(x,z) ?? BASE_ELEVATION_M) - BASE_ELEVATION_M; rotationY = -rotationDeg*PI/180; scale. */
export function heroTransform(hero: Pick<ManifestHero, 'lat' | 'lon' | 'rotationDeg' | 'scale'>, heightAt: HeightFn): HeroTransform {
  const { x, z } = lonLatToLocal(hero.lon, hero.lat);
  const y = (heightAt(x, z) ?? BASE_ELEVATION_M) - BASE_ELEVATION_M;
  return { position: { x, y, z }, rotationY: -hero.rotationDeg * Math.PI / 180, scale: hero.scale };
}

/** Spawn point 60 m south of the anchor: { x, z: z + 60 }. */
export const HERO_SPAWN_OFFSET_M = 60;
export function heroSpawn(hero: Pick<ManifestHero, 'lat' | 'lon'>): { x: number; z: number } {
  const { x, z } = lonLatToLocal(hero.lon, hero.lat);
  return { x, z: z + HERO_SPAWN_OFFSET_M };
}

export function heroModelUrl(worldBase: string, slug: string, sha256: string): string { return `${worldBase}heroes/${slug}/${sha256}/model.glb`; }

export function applyHeroTransform(obj: { position: { set(x: number, y: number, z: number): unknown }; rotation: { y: number }; scale: { setScalar(s: number): unknown } }, t: HeroTransform): void {
  obj.position.set(t.position.x, t.position.y, t.position.z);
  obj.rotation.y = t.rotationY;
  obj.scale.setScalar(t.scale);
}
