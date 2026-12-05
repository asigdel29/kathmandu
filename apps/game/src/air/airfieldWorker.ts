/** Makes the airfield's sheets on the terrain it is given (see airfieldMesh.ts and airfieldSheets.ts). */
import { buildSheets, terrainHeight, type Sheet, type TerrainTile } from './airfieldMesh.ts';
import type { TiaData } from './tia.ts';

export interface SheetsRequest { id: number; data: TiaData; tiles: TerrainTile[] }
export interface SheetsReply { id: number; sheets?: Sheet[]; error?: string }

const scope = self as unknown as { onmessage: ((e: MessageEvent<SheetsRequest>) => void) | null; postMessage(m: SheetsReply, transfer: Transferable[]): void };

scope.onmessage = (e) => {
  const { id, data, tiles } = e.data;
  try {
    const sheets = buildSheets(data, terrainHeight(tiles));
    scope.postMessage({ id, sheets }, sheets.flatMap((s) => [s.pos.buffer, s.uv.buffer, s.idx.buffer]));
  } catch (err) {
    scope.postMessage({ id, error: err instanceof Error ? err.message : String(err) }, []);
  }
};
