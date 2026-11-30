/** A reader for osmium's OPL text format (`osmium cat -f opl`), enough for nodes, ways and relations with tags. */

export type Tags = Record<string, string>;
export interface OplNode { id: number; lon: number; lat: number; tags: Tags }
export interface OplWay { id: number; nodes: number[]; tags: Tags }
export interface OplMember { type: 'n' | 'w' | 'r'; ref: number; role: string }
export interface OplRelation { id: number; members: OplMember[]; tags: Tags }
export interface OplData { nodes: Map<number, OplNode>; ways: Map<number, OplWay>; relations: Map<number, OplRelation> }

/** OPL writes every character it cannot keep as `%<hex code point>%` (a space is `%20%`, a comma `%2c%`). */
export function decodeOpl(s: string): string {
  return s.replace(/%([0-9a-fA-F]+)%/g, (_m, hex: string) => String.fromCodePoint(parseInt(hex, 16)));
}

function parseTags(field: string): Tags {
  const out: Tags = {};
  if (!field) return out;
  for (const kv of field.split(',')) {
    const eq = kv.indexOf('=');
    if (eq <= 0) continue;
    out[decodeOpl(kv.slice(0, eq))] = decodeOpl(kv.slice(eq + 1));
  }
  return out;
}

/** Parse the OPL text of an extract. Lines of other kinds and objects without coordinates are skipped. */
export function parseOpl(text: string): OplData {
  const data: OplData = { nodes: new Map(), ways: new Map(), relations: new Map() };
  for (const line of text.split('\n')) {
    const kind = line[0];
    if (kind !== 'n' && kind !== 'w' && kind !== 'r') continue;
    const fields = line.split(' ');
    const id = Number(fields[0]!.slice(1));
    let tags: Tags = {}, lon = NaN, lat = NaN, refs = '';
    for (let k = 1; k < fields.length; k++) {
      const f = fields[k]!;
      switch (f[0]) {
        case 'T': tags = parseTags(f.slice(1)); break;
        case 'x': lon = Number(f.slice(1)); break;
        case 'y': lat = Number(f.slice(1)); break;
        case 'N': case 'M': refs = f.slice(1); break;
        default: break;
      }
    }
    if (kind === 'n') {
      if (Number.isFinite(lon) && Number.isFinite(lat)) data.nodes.set(id, { id, lon, lat, tags });
    } else if (kind === 'w') {
      data.ways.set(id, { id, nodes: refs ? refs.split(',').map((n) => Number(n.slice(1))) : [], tags });
    } else {
      const members: OplMember[] = refs ? refs.split(',').map((m) => {
        const at = m.indexOf('@');
        return { type: m[0] as OplMember['type'], ref: Number(m.slice(1, at < 0 ? undefined : at)), role: at < 0 ? '' : decodeOpl(m.slice(at + 1)) };
      }) : [];
      data.relations.set(id, { id, members, tags });
    }
  }
  return data;
}
