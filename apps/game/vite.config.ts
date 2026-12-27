import { createReadStream, statSync } from 'node:fs';
import { extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Connect, type Plugin } from 'vite';
import { heroPlaces } from './build/heroPlaces.ts';
import { bootHints } from './build/bootHints.ts';
import { libraryName } from './build/libraryChunk.ts';

// Local builds write dist/tiles/<id>/<file> and dist/heroes/<slug>/<file>; published assets live at
// tiles/<id>/<inputsHash>/<file> and heroes/<slug>/<sha256>/<file>.
// In dev and preview, drop the hash segment so the runtime uses one URL scheme everywhere.
function localTileHashes(): Plugin {
  const strip = (url: string | undefined) => url?.replace(/^(\/world\/(?:tiles|heroes)\/[^/]+)\/[0-9a-f]{64}\//, '$1/');
  return {
    name: 'local-tile-hashes',
    configureServer(server) { server.middlewares.use((req, _res, next) => { req.url = strip(req.url); next(); }); },
    configurePreviewServer(server) { server.middlewares.use((req, _res, next) => { req.url = strip(req.url); next(); }); },
  };
}

const TYPES: Record<string, string> = { '.json': 'application/json', '.glb': 'model/gltf-binary', '.f32': 'application/octet-stream' };

// With KTM_WORLD_DIR set (absolute path), /world/* is served from that directory; missing files are 404
// (the tile loader treats 404 on optional files as absent). Registered after the hash strip.
function worldDir(): Plugin {
  const root = process.env.KTM_WORLD_DIR ? normalize(process.env.KTM_WORLD_DIR).replace(/[\\/]+$/, '') : undefined;
  const serve: Connect.NextHandleFunction = (req, res, next) => {
    const path = req.url?.split('?')[0];
    if (!root || !path?.startsWith('/world/')) { next(); return; }
    const file = normalize(join(root, decodeURIComponent(path.slice('/world/'.length))));
    if (!file.startsWith(root + sep)) { res.statusCode = 403; res.end(); return; }
    let size: number;
    try { const s = statSync(file); if (!s.isFile()) throw new Error('not a file'); size = s.size; } catch { res.statusCode = 404; res.end(); return; }
    res.setHeader('Content-Type', TYPES[extname(file)] ?? 'application/octet-stream');
    res.setHeader('Content-Length', size);
    res.setHeader('Cache-Control', 'no-cache');
    createReadStream(file).pipe(res);
  };
  return {
    name: 'ktm-world-dir',
    configureServer(server) { server.middlewares.use(serve); },
    configurePreviewServer(server) { server.middlewares.use(serve); },
  };
}

// /api/flights is a Pages Function in production (functions/api/flights.ts). Dev and preview answer it with the same
// module, so the client calls one URL everywhere.
function flightsApi(): Plugin {
  type Handler = (ctx: { request: Request; waitUntil(p: Promise<unknown>): void }) => Promise<Response>;
  const serve = (load: () => Promise<{ onRequestGet: Handler }>): Connect.NextHandleFunction => async (req, res, next) => {
    if (req.method !== 'GET' || req.url?.split('?')[0] !== '/api/flights') { next(); return; }
    try {
      const { onRequestGet } = await load();
      const out = await onRequestGet({ request: new Request(`http://${req.headers.host ?? 'localhost'}${req.url}`), waitUntil() {} });
      res.statusCode = out.status;
      out.headers.forEach((v, k) => res.setHeader(k, v));
      res.end(Buffer.from(await out.arrayBuffer()));
    } catch (e) {
      res.statusCode = 502; res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({ error: e instanceof Error ? e.message : 'flights failed' }));
    }
  };
  return {
    name: 'ktm-flights-api',
    configureServer(server) { server.middlewares.use(serve(() => server.ssrLoadModule('/functions/api/flights.ts') as Promise<{ onRequestGet: Handler }>)); },
    configurePreviewServer(server) { server.middlewares.use(serve(() => import('./functions/api/flights.ts') as Promise<{ onRequestGet: Handler }>)); },
  };
}

// paperkit-3d re-exports paperkit-cards, which no first-frame code uses.
const CARDS = /paperkit-cards\.js$/;

// Small modules that the first frame needs: in one file they are one request, and each file less is some 300 B less on the wire.
const SHARED = /\/(weather\/types|render\/frozen|paper\/palette|vehicles\/driveMath|world\/heroPlace|world\/FarGate|schema\/src\/vehicleTypes|physics\/walker|physics\/walls|camera\/FollowCamera|traffic\/NavGraph|camera\/view|world\/tileFetch|sky\/skyMoods|paper\/moods|paper\/glow|modes\/launches)\.ts$/;

// The deploy's name, written into index.html only. The error reports carry it.
const BUILD = process.env.KTM_BUILD ?? Date.now().toString(36);

export default defineConfig(({ mode, command }) => ({
  plugins: [localTileHashes(), worldDir(), flightsApi(), heroPlaces(), bootHints(BUILD)],
  // No SPA fallback: a missing optional asset (water.glb, a hero model) must be a 404, not index.html.
  appType: 'mpa',
  server: { port: 5173, strictPort: true, fs: { allow: ['../..'] } },
  // Source maps are about 9.7 MB per deploy and nobody reads them in production: only `vite build --mode development` writes them.
  // The modulepreload polyfill is for browsers without it (and without ES2022): not a player's.
  build: {
    target: 'es2022', sourcemap: mode === 'development', modulePreload: { polyfill: false },
    // paperkit-3d re-exports paperkit-cards. Saying that the part does nothing on load lets it go into the later chunks that use it, not into the first frame's.
    rolldownOptions: {
      treeshake: { moduleSideEffects: [{ test: CARDS, sideEffects: false }] },
      // One chunk for the first frame's libraries (build/libraryChunk.ts). Their imports are not pulled in with them: a later part stays later.
      output: { codeSplitting: { includeDependenciesRecursively: false, groups: [{ name: libraryName(fileURLToPath(new URL('./src/main.ts', import.meta.url)), CARDS) }, { name: 'shared', test: SHARED }] } },
    },
  },
  // Pre-bundled at start-up, so a first load (or a capture run) never hits an "optimized dependencies changed" reload.
  optimizeDeps: { exclude: ['@dimforge/rapier3d-compat'], include: ['three', 'three/addons/loaders/GLTFLoader.js', 'three/addons/libs/meshopt_decoder.module.js', 'three/addons/utils/BufferGeometryUtils.js'] },
}));
