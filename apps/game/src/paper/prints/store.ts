/**
 * The print worker's store: what a job drew, kept in the browser (IndexedDB) so that the next visit does not draw it again.
 *
 * Drawing is where a first visit's loading goes (a street prop, a vehicle or a temple is a dozen cards, 50-250 ms each), and it is the
 * same pixels every time: a job is deterministic, so what it drew is kept under the name of the code that drew it and a hash of the job. A repeat
 * visit then decodes pictures instead of painting them. The pictures are kept as WebP (a fifth of the bytes of the raw pixels, and a
 * decode in the background threads); the outline records and numbers go with them as they are. Nothing here runs on the main thread.
 *
 * A job is stored whole or not at all (one that several workers shared: each share in an entry of its own), under a key that names the
 * drawing code: the print worker's own file name, which the bundler makes from a hash of all the code and data in the file. A deploy that leaves that code as it was keeps the pictures. New drawing code
 * finds no entry of the old (they are cleared the first time it stores one), and a job whose inputs changed takes the place of its old
 * entry, so the store holds each job one time. A browser without IndexedDB, a full disk or a development server keep nothing.
 */
import type { Picture, Pixels, PrintRecord } from './replay.ts';
import { jobKey, type PrintJob, type Share } from './jobs.ts';

const DB = 'ktm-prints';
const STORE = 'jobs';
/** WebP quality of the pictures kept (1 would be lossless, at several times the encoding time). */
const QUALITY = 0.94;
/** Changes when the way a job is kept changes (an old entry is then not read). */
const FORMAT = 'w1';

interface KeptRecord {
  sig: string; at?: number; sheet?: number; box: PrintRecord['box']; pxPerUnit: number; mean: string; outline?: PrintRecord['outline'];
  image?: Blob; glow?: Blob;
}
interface Kept { records: KeptRecord[] }

/** FNV-1a over a string, as hex. */
function hash(s: string): string {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619) >>> 0;
  return h.toString(16);
}

/**
 * The key a job is kept under: the name of the drawing code, the format, the job's name, and a hash of everything that decides what
 * the job draws (the whole job). Undefined without a code name (a development server, where the name does not follow the code): nothing
 * is kept then.
 */
export function storeKey(job: PrintJob, code: string | undefined): string | undefined {
  if (!code || typeof indexedDB === 'undefined') return undefined;
  // typed arrays (a hero's terrain heights) are hashed by their bytes: JSON would write them one index at a time
  const text = JSON.stringify(job, (_k, v: unknown) => {
    if (!ArrayBuffer.isView(v)) return v;
    const b = new Uint8Array(v.buffer, v.byteOffset, v.byteLength);
    let h = 2166136261 >>> 0;
    for (let i = 0; i < b.length; i++) h = Math.imul(h ^ b[i]!, 16777619) >>> 0;
    return `${v.constructor.name}:${b.length}:${h.toString(16)}`;
  });
  return `${code}|${FORMAT}|${jobKey(job)}|${hash(text)}${hash(text.split('').reverse().join(''))}`;
}

let opened: Promise<IDBDatabase | undefined> | undefined;
function open(): Promise<IDBDatabase | undefined> {
  opened ??= new Promise((resolve) => {
    try {
      const q = indexedDB.open(DB, 1);
      q.onupgradeneeded = () => { q.result.createObjectStore(STORE); };
      q.onsuccess = () => resolve(q.result);
      q.onerror = () => resolve(undefined);
      q.onblocked = () => resolve(undefined);
    } catch { resolve(undefined); }
  });
  return opened;
}

const request = <T>(r: IDBRequest<T>): Promise<T | undefined> => new Promise((resolve) => { r.onsuccess = () => resolve(r.result); r.onerror = () => resolve(undefined); });
const done = (t: IDBTransaction): Promise<boolean> => new Promise((resolve) => { t.oncomplete = () => resolve(true); t.onerror = () => resolve(false); t.onabort = () => resolve(false); });


/** Pixels of a decoded picture (read back in the worker, where the page's copy is a plain put). */
async function decode(blob: Blob): Promise<Pixels> {
  const bitmap = await createImageBitmap(blob);
  try {
    const c = new OffscreenCanvas(bitmap.width, bitmap.height);
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.drawImage(bitmap, 0, 0);
    return { width: c.width, height: c.height, data: g.getImageData(0, 0, c.width, c.height).data };
  } finally { bitmap.close(); }
}

/** The name of the entry that holds a job, or a share of it. */
const entryName = (key: string, share?: Share): string => (share ? `${key}|${share.part}/${share.of}` : key);

/**
 * The records of a job, or of a share of it, from the entries kept for it (by name): its own entry, else its part of the whole job, which
 * another visit may have kept in one piece or in other shares. Undefined when they do not hold all of it.
 */
export function keptOf<R extends { at?: number; sheet?: number }>(entries: ReadonlyMap<string, readonly R[]>, key: string, share?: Share): readonly R[] | undefined {
  const own = entries.get(entryName(key, share));
  if (own) return own;
  let whole = entries.get(key);
  for (const name of entries.keys()) {
    if (whole) break;
    const of = Number(name.slice(key.length).split('/')[1]);
    const shares = Array.from({ length: of || 0 }, (_, part) => entries.get(entryName(key, { part, of })));
    if (shares.length && shares.every((s) => s)) whole = shares.flatMap((s) => s!).sort((a, b) => a.at! - b.at!);
  }
  return share ? whole?.filter((r) => r.sheet! % share.of === share.part) : whole;
}

/** The records of a job, or of a share of it, as they were kept, with their pictures decoded again (undefined when it was not kept, or cannot be read). */
export async function loadJob(key: string, share?: Share): Promise<PrintRecord[] | undefined> {
  const db = await open();
  if (!db) return undefined;
  try {
    const t = db.transaction(STORE), s = t.objectStore(STORE), all = IDBKeyRange.bound(key, `${key}|\uffff`);
    const names = request(s.getAllKeys(all)), values = request(s.getAll(all) as IDBRequest<Kept[]>);
    // Closed before the caller draws. A job that is not kept is drawn next, for seconds, in the same task as the answer: a read
    // left open that long holds back every other worker's write of what it drew, and every read queued behind those writes.
    await done(t);
    const found = await values;
    const kept = keptOf(new Map((await names)?.flatMap((name, i) => { const records = found?.[i]?.records; return records ? [[String(name), records] as const] : []; })), key, share);
    if (!kept) return undefined;
    return await Promise.all(kept.map(async (k): Promise<PrintRecord> => ({
      sig: k.sig, at: k.at, sheet: k.sheet, box: k.box, pxPerUnit: k.pxPerUnit, mean: k.mean, outline: k.outline,
      image: k.image ? await decode(k.image) : undefined,
      glow: k.glow ? await decode(k.glow) : null,
    })));
  } catch { return undefined; }
}

async function encode(p: Pixels): Promise<Blob> {
  const c = new OffscreenCanvas(p.width, p.height);
  c.getContext('2d')!.putImageData(new ImageData(p.data as Uint8ClampedArray<ArrayBuffer>, p.width, p.height), 0, 0);
  return c.convertToBlob({ type: 'image/webp', quality: QUALITY });
}

/** A job's pictures as they are now, copied before the page takes them (a transferred picture is gone from the worker). */
export interface Pictures { image?: Pixels; glow?: Pixels }
const copy = (p: Picture | null | undefined): Pixels | undefined => (p && !('close' in p) ? { width: p.width, height: p.height, data: p.data.slice() } : undefined);
export function copyPictures(records: readonly PrintRecord[]): Pictures[] {
  return records.map((r) => ({ image: copy(r.image), glow: copy(r.glow) }));
}

let cleared = false;
/** Keep a job, or a share of it: encode the copies of its pictures and write them in one transaction. Resolves whether it is kept. */
export async function saveJob(key: string, records: readonly PrintRecord[], pictures: readonly Pictures[], share?: Share): Promise<boolean> {
  try {
    const db = await open();
    if (!db) return false;
    const kept: KeptRecord[] = [];
    for (let i = 0; i < records.length; i++) {
      const r = records[i]!, p = pictures[i]!;
      kept.push({ sig: r.sig, at: r.at, sheet: r.sheet, box: r.box, pxPerUnit: r.pxPerUnit, mean: r.mean, outline: r.outline, image: p.image ? await encode(p.image) : undefined, glow: p.glow ? await encode(p.glow) : undefined });
    }
    const t = db.transaction(STORE, 'readwrite');
    const s = t.objectStore(STORE);
    if (!cleared) { // the first write of this code: what other code drew is cleared
      cleared = true;
      const prefix = `${key.split('|')[0]}|`;
      s.delete(IDBKeyRange.upperBound(prefix, true));
      s.delete(IDBKeyRange.lowerBound(`${prefix}\uffff`, true));
    }
    const older = key.slice(0, key.lastIndexOf('|') + 1); // what this job drew from other inputs
    s.delete(IDBKeyRange.bound(older, key, false, true));
    s.delete(IDBKeyRange.bound(`${key}|\uffff`, `${older}\uffff`));
    if (!share) s.delete(IDBKeyRange.bound(`${key}|`, `${key}|\uffff`)); // shares that never made a whole
    s.put({ records: kept } satisfies Kept, entryName(key, share));
    return await done(t);
  } catch { return false; }
}
