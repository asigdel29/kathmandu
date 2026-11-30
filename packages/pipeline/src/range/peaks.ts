import { lonLatToLocal } from '@ktm/geo';
import { parseOpl } from '../transit/opl.ts';

/** Named summits for the far range: `rim` is the valley's rim of hills, `himal` the snow peaks to the north. */
export type PeakKind = 'rim' | 'himal';
export interface CuratedPeak { id: string; en: string; ne: string; kind: PeakKind }
export interface Peak extends CuratedPeak { ele: number; x: number; z: number }

export const PEAKS_VERSION = 1;

/** OpenStreetMap `natural=peak` nodes. The display names are these, not the OSM `name` tags (several of those are Chinese). */
export const CURATED_PEAKS: readonly CuratedPeak[] = [
  { id: 'n2662582253', en: 'Shivapuri', ne: 'शिवपुरी', kind: 'rim' },
  { id: 'n3490869705', en: 'Phulchowki', ne: 'फुल्चोकी', kind: 'rim' },
  { id: 'n6333301847', en: 'Chandragiri', ne: 'चन्द्रागिरि', kind: 'rim' },
  { id: 'n5554703308', en: 'Nagarjun', ne: 'नागार्जुन', kind: 'rim' },
  { id: 'n5554697988', en: 'Champadevi', ne: 'चम्पादेवी', kind: 'rim' },
  { id: 'n5554725036', en: 'Nagarkot', ne: 'नगरकोट', kind: 'rim' },
  { id: 'n565159949', en: 'Manaslu', ne: 'मनास्लु', kind: 'himal' },
  { id: 'n1781744530', en: 'Himalchuli', ne: 'हिमालचुली', kind: 'himal' },
  { id: 'n4085224089', en: 'Ganesh Himal', ne: 'गणेश हिमाल', kind: 'himal' },
  { id: 'n3426381138', en: 'Langtang Lirung', ne: 'लाङटाङ लिरुङ', kind: 'himal' },
  { id: 'n3495849773', en: 'Jugal Himal', ne: 'जुगल हिमाल', kind: 'himal' },
  { id: 'n982202124', en: 'Dorje Lakpa', ne: 'दोर्जे ल्हाक्पा', kind: 'himal' },
  { id: 'n2686511084', en: 'Gauri Shankar', ne: 'गौरीशङ्कर', kind: 'himal' },
];

/** A plain metre value from an OSM `ele` tag ("2732", "2732.5", "2732 m"); undefined for anything else. */
export function parseEle(v: string | undefined): number | undefined {
  const m = v === undefined ? null : /^\s*(-?\d+(?:\.\d+)?)\s*(?:m)?\s*$/.exec(v);
  return m ? Number(m[1]) : undefined;
}

const round1 = (v: number): number => Math.round(v * 10) / 10;

/**
 * The curated peaks from the OPL text of an extract of `natural=peak` nodes, highest first. Position is the node's,
 * in world metres (lonLatToLocal). Throws, naming the peak, when a node is missing or has no parsable `ele`.
 */
export function buildPeaks(opl: string, curated: readonly CuratedPeak[] = CURATED_PEAKS): Peak[] {
  const { nodes } = parseOpl(opl);
  const peaks: Peak[] = curated.map((c) => {
    const node = nodes.get(Number(c.id.slice(1)));
    if (!node) throw new Error(`peak ${c.id} (${c.en}) is not in the extract as a natural=peak node; re-run the range step with --force after checking the Nepal extract`);
    const ele = parseEle(node.tags.ele);
    if (ele === undefined) throw new Error(`peak ${c.id} (${c.en}) has no parsable ele tag: ${JSON.stringify(node.tags.ele ?? null)}`);
    const p = lonLatToLocal(node.lon, node.lat);
    return { id: c.id, en: c.en, ne: c.ne, kind: c.kind, ele, x: round1(p.x), z: round1(p.z) };
  });
  return peaks.sort((a, b) => b.ele - a.ele);
}

/** The compact JSON published as `data/v1/range/peaks.json`. */
export function peaksJson(peaks: readonly Peak[]): string {
  return JSON.stringify({ version: PEAKS_VERSION, peaks });
}
