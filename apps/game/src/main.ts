import * as THREE from 'three';
import { BASE_ELEVATION_M, inGrid, lonLatToLocal, parseTileId, TILE_SIZE_M, tileId, tileIndexAt, tileOrigin, type TileId } from '@ktm/geo';
import type { VehicleType } from '@ktm/schema';
import heroPlaces from 'virtual:hero-places';
import { LazyAudio } from './audio/lazy.ts';
import type { AudioState } from './audio/Audio.ts';
import { CameraDirector } from './camera/Director.ts';
import { snapToStreet } from './camera/streetSnap.ts';
import { lazyStart } from './camera/lazyStart.ts';
import { landmarkCover } from './world/landmarkPlan.ts';
import { ExploreInput, type Gestures } from './camera/ExploreInput.ts';
import { latency } from './perf/latency.ts';
import { wantsLowLatency } from './render/lowLatency.ts';
import type { PuppetBatch } from './people/PuppetBatch.ts';
import { freezeStatic } from './render/frozen.ts';
import { GroupCull } from './render/groupCull.ts';
import { DynamicCull } from './render/dynamicCull.ts';
import { setPrintShare, useFullPrints } from './paper/phonePrints.ts';
import { pickQuality, QUALITY } from './render/quality.ts';
import { DIORAMA_DIST_M, FollowCamera, headingOfYaw, PITCH_DEFAULT_DEG, yawOfHeading } from './camera/FollowCamera.ts';
import { shakeOnImpacts } from './camera/impactShake.ts';
import { clampView, EXPLORE_FOV_DEG, formatHash, HOME_VIEW, parseHash, WALK_DEFAULT_DIST_M, WALK_DEFAULT_TILT_DEG, type View } from './camera/view.ts';
import { readConfig } from './config.ts';
import type { Trap } from './boot/errorTrap.ts';
import { Input, type DriveAxes } from './input/Input.ts';
import type { MapScreen } from './map/MapScreen.ts';
import type { Minimap } from './map/Minimap.ts';
import type { RouteTracker } from './map/route.ts';
import { headingFromDirection, type XZ } from './map/projection.ts';
import { Waypoint } from './map/waypoint.ts';
import type { DebugMission } from './missions/debug.ts';
import type { Markers } from './missions/Markers.ts';
import type { ListView, MissionSystem } from './missions/MissionSystem.ts';
import type { DriveUi } from './activities/Drive.ts';
import { ACTIVITIES } from './activities/types.ts';
import { PhysicsHost } from './physics/PhysicsHost.ts';
import { KinematicWalker, WalkWorld, WALKER } from './physics/walker.ts';
import { Character, seatKind } from './player/Character.ts';
import { footLiftAt } from './player/footLift.ts';
import { loadResume, rememberFirstStep, type SaveData, type SaveStorage, reloadUrl, startAutosave, writeSave } from './state/Save.ts';
import zonesJson from '../../../world/style/zones.json';
import { Hud, formatClock, relativeBearing, toneFor } from './ui/Hud.ts';
import { PaperMenus } from './ui/Menus.ts';
import { CameraUi } from './ui/CameraUi.ts';
import { ExploreHud } from './ui/ExploreHud.ts';
import { showLoadFailed } from './ui/loadFailed.ts';
import { once } from './boot/once.ts';
import { ModeBar } from './ui/ModeBar.ts';
import { Layers, loadLayers } from './ui/Layers.ts';
import { buildPlaceIndex } from './ui/places.ts';
import { keymap } from './input/keymap.ts';
import { motionNow, onSettings, startSettings } from './state/settings.ts';
import { LANG_KEY, pickLang, t as tr, useLang, type Key, type Vars } from './ui/strings.ts';
import { parkedOnce } from './vehicles/parkedOnce.ts';
import { fallbackSpawns, fixedSteps, lineupSpawns, nearestWithin, propSpawns, yawTowards } from './vehicles/Garage.ts';
import type { Vehicle } from './vehicles/Vehicle.ts';
import { msToKmh } from './vehicles/driveMath.ts';
import { ImpactBus } from './vehicles/impactBus.ts';
import { DrawGate } from './render/drawGate.ts';
import { CameraWatch } from './render/cameraWatch.ts';
import { DynamicResolution, dynamicResolutionEnabled } from './render/dynamicResolution.ts';
import { LightWalk, ProgramWarmer, shadowStandIns, type WarmRenderer } from './render/programWarm.ts';
import type { TextureUploader } from './render/uploadBudget.ts';
import { tileWork } from './world/tileWork.ts';
import { prints } from './paper/prints/service.ts';
import { createClock, nightAmount } from './world/Clock.ts';
import { countCards, PAGE_LIGHT, PAGE_TIME, PaperLook, updateGlow, type PaperHook, type WalkResult } from './paper/index.ts';
import { heroSpawn } from './world/heroPlace.ts';
import { HeroGate } from './world/HeroGate.ts';
import { FarGate } from './world/FarGate.ts';
import type { FarField } from './world/FarField.ts';
import { ringLevel, RING_STEPS_M, desiredTiles } from './world/rings.ts';
import { startSetOf } from './world/startSet.ts';
import { BootScreen } from './boot/screen.ts';
import { TILE_KB } from './boot/progress.ts';
import { keepFetched, registerCache } from './boot/cache.ts';
import { loadManifest, verifyManifest } from './world/manifest.ts';
import type { PropsRenderer } from './world/PropsRenderer.ts';
import { PropsGate } from './world/PropsGate.ts';
import type { StreetLife } from './paper/life.ts';
import { StreetLights } from './world/StreetLights.ts';
import { TileLoader, createSurfaceMaterials, stagePace } from './world/TileLoader.ts';
import { cardLimit, firstView } from './boot/cardWait.ts';
import { behindTheScreen } from './boot/width.ts';
import { nextFrame } from './frame.ts';
import { TileStreamer } from './world/TileStreamer.ts';
import { NavGraph } from './traffic/NavGraph.ts';
import type { Traffic } from './traffic/Traffic.ts';
import type { Pedestrians, PedCar } from './people/Pedestrians.ts';
import type { WaterField } from './sail/waterField.ts';
import type { SailSession } from './sail/SailSession.ts';
import type { BoatKind } from './sail/boat.ts';
import type { GliderSession, PigeonSession } from './fly/FlightSession.ts';
import type { PerchField, Perch, Sky } from './fly/flight.ts';
import type { Pigeons } from './fly/Pigeons.ts';
import { GLIDE_LAUNCHES, launchXZ, SAIL_LAUNCHES } from './modes/launches.ts';
import { modeOf, type Mode } from './modes/modes.ts';
import type { Action } from './modes/pickers.ts';
import type { SkyCard } from './ui/SkyCard.ts';
import type { WeatherPaper } from './paper/weatherPaper.ts';
import type { TiharStrings } from './paper/tiharStrings.ts';
import type { Signage } from './paper/signage/Signage.ts';
import type { SkySystem } from './sky/SkySystem.ts';
import type { RoadNames } from './ui/RoadNames.ts';
import { WeatherPoller } from './weather/poller.ts';
import { WeatherSystem } from './weather/system.ts';
import { isTihar } from './weather/tihar.ts';
import { WIND } from './weather/wind.ts';
import type { AirTraffic, AirDebug } from './air/AirTraffic.ts';
import type { ExploreUi } from './ui/ExploreUi.ts';
import type { PlaceSearch, Entry } from './explore/search.ts';
import type { Stop, VisitTracker } from './explore/landmarks.ts';
import type { StripContext } from './explore/photo.ts';
import type { Tour } from './explore/tour.ts';

interface KtmDebug {
  speed: number; speedKmh: number; driving: VehicleType | null; vehicles: number; trafficCount: number; audio?: AudioState; temples: number; pedCount: number;
  /** The accepted mission (null when none): status and current step index (steps.length once done). */
  mission: { id: string; status: string; step: number; markers: number } | null;
   mapOpen: boolean; waypoint: XZ | null;
  /** `explore` (the free camera) or `walk` (the chase camera). */
  cameraMode?: string;
  /** walk, drive, sail or fly; the height above the ground while flying, m. */
  mode: string; altitude: number;
  /** On foot with a vehicle in reach of the interact key (`ENTER_RADIUS_M`): the prompt shows exactly then. */
  nearVehicle?: boolean;
  /** Crashes of the driven vehicle so far (impact events) and the strength of the last one, 0 to 1. */
  impacts?: number; impact?: number;
  /** The running Drive activity's kind (none when there is none). */
  activity?: string;
  /** Live aircraft: the feed, the planes in range and the tags on screen. */
  air?: AirDebug;
  /** What the workers have done so far: print jobs (and the failures) and tile dressing jobs. */
  workers?: { prints: { jobs: number; failed: number; hit: number; miss: number; cached?: number; stored?: number; megapixels?: number; byKind?: Record<string, { n: number; ms: number; first: number; last: number }> }; tiles: { jobs: number; failed: number } };
}
declare global { interface Window { __ktmReady?: boolean; __ktmLoaded?: boolean; __ktmStart?: { tiles: string[]; at: number }; __ktm?: unknown; __ktmDebug?: KtmDebug } }

const STEP = 1 / 60;
// The 0.25 s frame clamp is the binding limit: 15 steps, so frame rates down to 4 fps still simulate in real time.
const MAX_STEPS = 15;
// `autodrive=1` is for headless test runs, where a software renderer can drop to ~1 fps; allow up to 1.5 s per frame there.
const AUTODRIVE_MAX_FRAME_S = 1.5;
const WARM_FRAME_MS = 1000;
const ENTER_RADIUS_M = 3;
/** The circle around the walker that a hero's walls must not go through. */
const WALKER_RADIUS_M = 0.5;
/** A vehicle of the player's this far from him is out of sight and may be moved. */
const OUT_OF_SIGHT_M = 150;
/** The most texture the landmarks may hold, on a phone or a device with little memory, and on any other. */
const PHONE_HERO_BYTES = 150e6, DESKTOP_HERO_BYTES = 600e6;
/** Walking this near a vehicle starts loading the physics it needs, so that getting in costs no wait. */
const PRELOAD_RADIUS_M = 10;
/** A parked vehicle this close to the player (or the vehicle he drives) gets a physics body once the world is up. */
const PARKED_BODY_RADIUS_M = 60;
const AUTODRIVE_S = 5;
const CAPSULE_LIFT_M = 1.2;
const LOST_BELOW_Y = -500;
const MINIMAP_INTERVAL_S = 1 / 15;
const RESUME_LOOK_M = 20;
/** A walker this far from the start of a link has left it: a reload keeps his own spot. */
const LEFT_LINK_M = 5;
/** How far around the view's centre the full-detail tiles must be in before the hero is set down (the street he snaps to may lie across a tile edge, and he walks into the buildings there). */
const WALK_REACH_M = 120;
/** Beyond this distance the free camera sees the city too small for traffic and people to matter: they stand still. */
const RING_NEAR_M = RING_STEPS_M[0];
/** The most the first frame waits for the live weather and air to answer, ms. */
const LIVE_WAIT_MS = 2000;
/** Behind the loading screen the textures that arrive are uploaded (and the programs of what arrives linked) in slices of this many ms, this often, ms. */
const WARM_SLICE_MS = 20;
const WARM_EVERY_MS = 150;
const WARM_LINK_EVERY_MS = 1500;
/** How long a held screen draws again after something changed on it (a resize, input, the tab shown). */
const REDRAW_MS = 400;

const NO_LIST: ListView = { rows: [], footer: '' };
/** The keys of the Drive interface (the vehicle, boat and flight pickers): kept until that interface exists. */
const DRIVE_KEYS = [['KeyG', 'drive'], ['KeyB', 'sail'], ['KeyT', 'fly']] as const;
type MissionsRuntime = typeof import('./missions/runtime.ts');
const loadMissions = (): Promise<MissionsRuntime> => loadUi();
// The parts the first frame does not use: each one chunk, fetched once.
/** Whether a part's code has failed to download on this visit, and what to do when one does (`main` says). */
let lost = false;
let onLost = (): void => {};
const lose = (e: unknown): never => { lost = true; onLost(); throw e; };
/** A part of the game behind `import()`: asked for once, again after a failure, and the failure is said (`onLost`). */
const part = <T>(load: () => Promise<T>): (() => Promise<T>) => once(() => load().catch(lose));
type DriveKit = typeof import('./late/driveKit.ts');
type RidesKit = typeof import('./late/ridesKit.ts');
type ExploreKit = typeof import('./late/exploreKit.ts');
type MapKit = typeof import('./late/mapKit.ts');
type AirKit = typeof import('./late/airKit.ts');
type SkyKit = typeof import('./sky/SkySystem.ts');
type StreetKit = typeof import('./late/streetKit.ts');
type HeroKit = typeof import('./paper/puppet.ts');
type UiKit = typeof import('./late/uiKit.ts');
type ControlsContext = import('./late/controlsKit.ts').ControlsContext;
const loadDrive = part((): Promise<DriveKit> => import('./late/driveKit.ts'));
const loadRides = part((): Promise<RidesKit> => import('./late/ridesKit.ts'));
/** The landmarks, search and Photo mode, the maps, the missions and the landmark catalogue: one chunk (`late/uiKit.ts`), three parts of the game. */
const loadUi = part((): Promise<UiKit> => import('./late/uiKit.ts'));
const loadExplore = (): Promise<ExploreKit> => loadUi();
const loadMaps = (): Promise<MapKit> => loadUi();
const loadAir = part((): Promise<AirKit> => import('./late/airKit.ts'));
const loadSky = part((): Promise<SkyKit> => import('./sky/SkySystem.ts'));
/** The whole landmark catalogue (names, notes, facts): with the explore and map chunks, not the first frame, which reads only the places in it (`virtual:hero-places`). */
const loadHeroesJson = async () => (await loadUi()).heroesJson;
const loadStreet = part((): Promise<StreetKit> => import('./late/streetKit.ts'));
const loadHeroKit = part((): Promise<HeroKit> => import('./paper/puppet.ts'));
/** A task of its own: the thread is given back to the page (a frame may be drawn) before what follows runs. */
const nextTask = (): Promise<void> => new Promise<void>((r) => { const c = new MessageChannel(); c.port1.onmessage = () => { c.port1.close(); r(); }; c.port2.postMessage(0); });
/** An idle moment, for what can wait for one. */
const idleGap = (): Promise<void> => new Promise<void>((r) => { if ('requestIdleCallback' in window) requestIdleCallback(() => r(), { timeout: 120 }); else setTimeout(r, 40); });

/** localStorage, in which what the browser denies (the whole of it, or one call) reads as empty and writes nothing. */
function saveStorage(): SaveStorage {
  return {
    getItem: (k) => { try { return window.localStorage.getItem(k); } catch { return null; } },
    setItem: (k, v) => { try { window.localStorage.setItem(k, v); } catch { /* denied or full */ } },
    removeItem: (k) => { try { window.localStorage.removeItem(k); } catch { /* denied */ } },
  };
}

/** Errors are caught from the first moment (the trap of index.html, boot/errorTrap.ts) and reported by a late part. */
const trap = (window as unknown as { __ktmTrap?: Trap }).__ktmTrap;

async function main(): Promise<void> {
  const baseConfig = readConfig(location.search, import.meta.env.VITE_WORLD_BASE_URL ?? '/world/');
  // Missions (the catalog, the system, the pins and the mission cards) load after the first frame; a `?mission=` debug run
  // needs the catalog to place its spawn, so it waits for them.
  const missionsEarly = baseConfig.mission ? await loadMissions() : undefined;
  const debugMission: DebugMission = missionsEarly ? missionsEarly.resolveDebugMission(baseConfig, missionsEarly.MISSIONS) : { config: baseConfig, mission: undefined };
  if (debugMission.warning) console.warn(debugMission.warning);
  const config = debugMission.config;
  if (new URLSearchParams(location.search).has('capture')) document.body.classList.add('capture');
  // A player's visit (not a test or a capture run) draws its first frame from what it needs alone; the vehicles, Sail and Fly,
  // the maps, the landmarks and search, the sky and the air traffic load once that frame is out. A test or a capture run loads
  // them where they always were built, so its frames do not depend on timing.
  const lean = !navigator.webdriver && !document.body.classList.contains('capture');
  // A player's visit waits behind the loading screen of index.html (a test or a capture run has none): it goes once the start set is in, built and drawn (`settleAndHandOff`).
  const boot = lean ? BootScreen.attach() : undefined;
  if (!boot) document.getElementById('boot')?.remove();
  if (boot) registerCache(import.meta.env.BASE_URL); // the immutable files (code, tiles, heroes) come from the cache on the next visit
  if (boot) { behindTheScreen.on = true; stagePace.task = true; } // behind the screen: more print workers, and heavy stages one after another with no frame between them
  /** True from the first paint to the hand-off: the keys the player presses on the loading screen are not the game's yet (they would move the view the screen is loading). */
  let loading = boot !== undefined;
  if (boot) for (const type of ['keydown', 'keyup', 'wheel'] as const) addEventListener(type, (e) => { if (loading) e.stopImmediatePropagation(); }, { capture: true, passive: false });
  /** What the loading screen waits for beyond the tiles (each is in when it settles). */
  const startWaits: Promise<unknown>[] = [];
  const startWait = <T>(p: Promise<T>, name = 'wait'): Promise<T> => { startWaits.push(p.catch(() => undefined).then(() => { performance.mark(`ktm:in:${name}`); })); return p; };
  /** The world is in front of the player: the loading screen has handed off (or there was none and the first frame is out). What waits for it is printed in idle moments of play. */
  let handOff = (): void => {};
  const handedOff = new Promise<void>((r) => { handOff = r; });
  /** Lets the rest of the tile ring start (what the first view does not show waits for the hand-off). */
  let releaseRest = (): void => {};
  /** The tiles of the start set, for the page's measures (`window.__ktmStart`). */
  let startIds: TileId[] = [];
  // The paper test card (the material check) is a QA page, not the game: its code loads only for `?test`.
  if (config.test) { const { runTestCard } = await import('./paper/testScene.ts'); await runTestCard(config); return; }
  if (config.props) { const { runPropsSheet } = await import('./paper/propsSheet.ts'); await runPropsSheet(config); return; }
  const T0 = performance.now();
  // The last session's position, time and vehicle, except where the URL names them explicitly.
  const storage = saveStorage();
  // The interface language: the URL, the player's setting, then the browser. Nepali's table is its own chunk, asked for now and
  // waited for just before the interface is built.
  // The player's settings (their own entry, not the save): text size, motion, keys and language, on the page before the interface.
  const settings = startSettings(storage);
  const langReady = useLang(pickLang({ search: location.search, stored: settings.lang ?? storage.getItem(LANG_KEY), languages: navigator.languages })).catch(lose).catch((e: unknown) => console.warn('language', e));
  const resume = loadResume(storage, location.search);
  // The camera opens in Explore (the free camera over the valley) unless the URL names a spawn, a vehicle, a hero or a
  // mission, or asks for `mode=walk`, or the save was left in a vehicle: then it opens on foot, as those links always did.
  // A ride starts from the ground, so its link opens on foot too, whatever `mode` says.
  const walkStart = config.mode === 'walk' || config.ride !== undefined || (config.mode !== 'explore' && Boolean(config.spawn || config.vehicle || config.activity || config.hero || config.autodrive || config.mission || resume.vehicle));
  const startNow = Date.now();
  const startVehicle = config.vehicle ?? (walkStart && !config.ride ? resume.vehicle : undefined); // a ride leaves the saved vehicle where it is
  // What a link needs before the first frame: a start in a vehicle or an activity, a ride, a named place.
  const driveNow = !lean || Boolean(startVehicle || config.activity || config.garage.length > 0 || config.ride);
  const ridesNow = !lean || Boolean(config.ride);
  const exploreNow = !lean || Boolean(config.place);
  // Weather: the live feed (polled from the game loop, offline falls back to a default sky) or a chosen preset.
  const weather = new WeatherSystem({
    poller: new WeatherPoller((url) => fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))),
    mode: config.weather, clearAir: config.clearAir,
  });
  // The live feed is asked for now, while the manifest and the paper are on their way, so the wait for it before the first frame is the time it takes, not that plus theirs.
  if (weather.mode === 'live') weather.poll(startNow);
  const manifest = await loadManifest(config.worldBase);
  performance.mark('ktm:manifest');
  /** Parts that load after the first frame, in the order they appear. */
  const later: Array<{ name: string; prio: number; run: () => Promise<unknown> }> = [];
  const defer = (name: string, prio: number, run: () => Promise<unknown>): void => { later.push({ name, prio, run }); };
  /** From this priority on a late part waits for the ones before it (they show; these are heavy on this thread and nothing the player looks for). */
  const HEAVY_PRIO = 9;
  /** What the game exposes to the capture hook and the tests (`window.__ktm`), once it exists: a late part adds itself. */
  const expose = (o: object) => { if (window.__ktm) Object.assign(window.__ktm, o); };
  const debug: KtmDebug = { speed: 0, speedKmh: 0, driving: null, vehicles: 0, trafficCount: 0, temples: 0, pedCount: 0, mission: null, mapOpen: false, waypoint: null, mode: 'walk', altitude: 0 };
  window.__ktmDebug = debug;
  // The vehicles' tunings come with the vehicles' chunk.
  let driveKit: DriveKit | undefined;
  const tunings = { get vehicles() { return driveKit!.tunings.vehicles; } };

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(EXPLORE_FOV_DEG, innerWidth / innerHeight, 0.5, 600);
  // The one look: paper (renderer, light rig, lens, moods). The old realistic path is gone.
  // A phone or a tablet draws the lite picture (a smaller shadow map, fewer shadow samples, a lower floor for the dynamic resolution); `?quality=` decides otherwise.
  const tier = pickQuality({ search: location.search, coarsePointer: matchMedia('(pointer: coarse)').matches, capture: navigator.webdriver || document.body.classList.contains('capture') });
  const quality = QUALITY[tier];
  const look = new PaperLook(scene, camera, { quality, diagKey: config.diagKey, exposureScale: config.exposureScale, lowLatency: wantsLowLatency(location.search, navigator.webdriver || document.body.classList.contains('capture')) });
  // A player's paper is printed in the print worker once the first frame is up (the worker's script stays out of the
  // way of the start); a test or a capture prints on this thread, as it always did.
  const printsInWorker = new URLSearchParams(location.search).has('workers') || (!navigator.webdriver && !document.body.classList.contains('capture')); // `?workers` puts the worker path on under a test too
  prints.enabled = false;
  const renderer = look.renderer;
  setPrintShare(quality.printShare); // before anything is baked
  // Checking every new program's logs and link status is a handful of blocking round trips to the GPU process each (about 4 s of the
  // main thread over the valley route). A development build and `?shaderErrors` keep the check; a player's build does without.
  renderer.debug.checkShaderErrors = import.meta.env.DEV || new URLSearchParams(location.search).has('shaderErrors');
  document.body.appendChild(renderer.domElement);
  const gate = new DrawGate();
  addEventListener('resize', () => { look.setSize(innerWidth, innerHeight); gate.poke(performance.now(), REDRAW_MS); }); // a resize clears the canvas
  // Anything the player does on a held screen (a key, a press, a drag, the wheel) ticks the interface at once and draws again briefly.
  for (const type of ['keydown', 'keyup', 'pointerdown', 'pointerup', 'wheel', 'focus'] as const) addEventListener(type, () => gate.poke(performance.now(), REDRAW_MS), { passive: true });
  addEventListener('pointermove', (e: Event) => { if ((e as PointerEvent).buttons !== 0) gate.poke(performance.now(), REDRAW_MS); }, { passive: true });
  document.addEventListener('visibilitychange', () => gate.poke(performance.now(), REDRAW_MS));

  // Rigid-body physics (Rapier) is for vehicles and loads on call; the hero on foot needs none of it (physics/walker.ts).
  const physics = new PhysicsHost(() => import('./physics/rapier.ts').catch(lose));
  const walk = new WalkWorld();
  // the search for a way out comes with the vehicles' chunk; before it, a walker set down is judged by the outlines
  walk.trapped = (x, z, feet, ground) => driveKit?.shutIn(walk, x, z, feet, ground) ?? walk.inside(x, z, feet + WALKER.step, feet + WALKER.height);
  performance.mark('ktm:physics');
  const clock = createClock({ timeGiven: config.timeGiven, timeOfDay: config.timeOfDay, resumeTime: resume.timeOfDay, date: config.date, frozen: config.freeze, nowMs: startNow });
  const sunNow = () => clock.sunTimes();
  // The live sky is asked for before the first frame (a short wait at most), so the world opens in today's weather rather than changing under the player.
  if (weather.mode === 'live') {
    for (let waited = 0; waited < LIVE_WAIT_MS && !weather.poller.settled; waited += 50) await new Promise((r) => setTimeout(r, 50));
  }
  look.setTime(clock.time, config.mood, sunNow());
  look.setWeather(weather.look(startNow));
  updateGlow();
  const loader = new TileLoader(config.worldBase, manifest, createSurfaceMaterials(look.materials, look.buildings), () => import('./world/groundDecree.ts').catch(lose));
  // The street's dressing (props, the street's life, boards and road names, the Tihar strings, the weather's paper) is one chunk:
  // a player's first frame draws without it, the chunk comes a moment after, and the tiles that arrive meanwhile wait in the gate.
  const propsGate = new PropsGate();
  let streetKit: StreetKit | undefined;
  let street: { props: PropsRenderer; strings: TiharStrings; signage: Signage; roadNames: RoadNames; weatherPaper: WeatherPaper } | undefined;
  let life: StreetLife | undefined;
  let flyers: ReturnType<typeof prints.prepare> | undefined;
  /** Where the street's code is up: the renderer takes the waiting tiles, and the things that hang from them follow the tiles in and out. */
  const buildStreet = (kit: StreetKit, focus?: THREE.Vector3): void => {
    streetKit = kit;
    const props = new kit.PropsRenderer(scene, look.materials, camera);
    props.standing = loading; // behind the loading screen the props that come into reach stand at once
    // Weather and festival paper: tissue rain, mist sails and the Tihar light strings on the old cores.
    const weatherPaper = new kit.WeatherPaper(scene, look.materials, look.paper, camera);
    const strings = new kit.TiharStrings(scene, look.paper);
    // The printed words: shop boards, bus stops and place tags as paper, road names on the HUD. They follow the tiles in and out.
    const signage = new kit.Signage(scene, look.paper, camera);
    const roadNames = new kit.RoadNames(document.body);
    roadNames.visible = config.signs;
    props.hooks = {
      add: (t) => {
        strings.addTile(t);
        if (!config.signs) return;
        signage.addTile({ id: t.id, height: t.height, shops: t.shops, stops: t.stops, labels: t.labels, stepOffset: (x, z) => t.page.stepOffset(x, z) });
        roadNames.addTile(t);
      },
      remove: (id) => { strings.removeTile(id); signage.removeTile(id); roadNames.removeTile(id); },
    };
    props.precompile = precompile; signage.precompile = precompile; // their programs are linked in the background before they are shown
    street = { props, strings, signage, roadNames, weatherPaper };
    propsGate.attach(props, focus);
    expose({ weatherPaper, strings });
  };
  const streetLights = new StreetLights(scene, () => propsGate.lamps());
  const streamer = new TileStreamer(scene, physics, walk, propsGate, loader, look.buildings);
  /** The crowd's instanced figures: made with the people (the vehicles' chunk), drawn with the scene's culling. */
  let crowdBatch: PuppetBatch | undefined;
  // New shader programs are linked in parallel by the driver before what needs them is shown: a first draw would otherwise wait for the link on this thread.
  // The scene is drawn into the post pass's linear target, and a program is keyed on the target it is drawn into: compiled against the canvas
  // (no target set) it would be a program nothing uses, and the first real draw would link its own on this thread.
  const warmer = new ProgramWarmer(renderer as unknown as WarmRenderer);
  warmer.eager = true; // under the loading screen no frame is running to spare: the reads are made at once, until the world is up
  // each compile call walks the whole scene for its lights (tens of ms with the heroes in): this answers the walk from a short list
  const lights = new LightWalk(scene);
  const compileInScene = (o: THREE.Object3D, target: THREE.WebGLRenderTarget = look.post.rtScene, lit = true): Promise<void> => {
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(target);
    // what the shadow pass will draw it with (a depth program `compile` does not build) is linked beside it
    const shadows = shadowStandIns(o);
    const done = lights.during(() => Promise.all([renderer.compileAsync(o, camera, lit ? scene : (o as unknown as THREE.Scene)), shadows.children.length ? renderer.compileAsync(shadows, camera, scene) : undefined]));
    renderer.setRenderTarget(was);
    // linked in the background, then read for the first time a few ms per frame, so the first draw is neither
    return done.then(() => Promise.all([warmer.warm(o), warmer.warm(shadows)]), () => undefined).then(() => undefined);
  };
  // Its textures are sent to the GPU before it is shown too, at most a millisecond of uploads a frame (#210), not all in its first frame.
  // The uploader is fetched after the first frame (the core JS stays as it is); until then the textures go with the first draw, under the loading screen.
  let uploads: TextureUploader | undefined;
  /** The landmarks' own uploader, never eager: a landmark is tens of 2048 px sheets, seconds of work if sent in one task. */
  let heroUploads: TextureUploader | undefined;
  defer('uploads', 0, () => import('./render/uploadBudget.ts').then((m) => { uploads = new m.TextureUploader((t) => renderer.initTexture(t)); uploads.eager = loading; // its frame comes from a timer after 100 ms at most, and the uploader's own fallback (send all that is left) must not beat it
    heroUploads = new m.TextureUploader((t) => renderer.initTexture(t), { budgetMs: 8, fallbackMs: 60_000, nextFrame: (f) => { void nextFrame().then(f); } }); }));
  const precompile = (o: THREE.Object3D): Promise<void> => (uploads ? Promise.all([compileInScene(o), uploads.warm(o)]).then(() => undefined) : compileInScene(o));
  // The blur of the Walk lens is a 60-tap shader whose link holds a frame for the better part of 100 ms: it is linked before the lens first
  // draws it (a mode switch), and again whenever the frame's size gives it a new tap count.
  const linkBlur = (): Promise<void> => { const b = look.blurStandIn(); return compileInScene(b.object, b.target, false); }; // a full-screen pass is drawn alone, with no lights: its program is keyed on that
  look.blurChanged = () => { void linkBlur(); };
  streamer.precompile = precompile;
  const precompileHero = (o: THREE.Object3D): Promise<void> => Promise.all([compileInScene(o), heroUploads?.warm(o)]).then(() => undefined);
  if (!lean) buildStreet(await loadStreet());
  /** Whether the game is up (`handedOff`): from then on the far landmarks are built, and the camera says where the player is. */
  const vehicles: Vehicle[] = []; // declared before the heroes: a hero's walls take away the parked ones they would go through
  // The player's own vehicles, never taken away: the one he drove last, and the one the run started in.
  let lastDriven: Vehicle | null = null;
  let startCar: Vehicle | null = null;
  let isUp = false;
  void handedOff.then(() => { isUp = true; });
  /** Whether the player has been put down at his start. */
  let isPlaced = false;
  /** The circle around a vehicle that walls must not go through. */
  const vehicleRadius = (v: Vehicle): number => Math.hypot(v.tuning.width, v.tuning.length) / 2;
  /** The vehicles he drove last and started in, while he is not in them. */
  const ownVehicles = (): Vehicle[] => [...new Set([lastDriven, startCar])].flatMap((v) => (v && !v.occupied && vehicles.includes(v) ? [v] : []));
  /** The road spot nearest `from`, ring by ring round it, where this type has room and `fits`. */
  const clearRoadSpot = (type: Vehicle['type'], from: { x: number; z: number }, fits: (s: { x: number; z: number }) => boolean) => {
    for (let ring = 0; driveKit && ring <= 120; ring += 15) {
      for (let a = 0; a < 8; a++) {
        const spot = vehicleSpots().near(type, { x: from.x + ring * Math.cos(a * Math.PI / 4), z: from.z + ring * Math.sin(a * Math.PI / 4) });
        if (spot && fits(spot)) return spot;
      }
    }
    return undefined;
  };
  // The paper heroes (the temples) are built by their own chunk, asked for when a hero tile is in or once the first frame is out.
  const heroes = new HeroGate(async () => {
    const { HeroLoader } = await import('./world/HeroLoader.ts').catch(lose);
    return new HeroLoader(scene, config.worldBase, manifest, (x, z) => streamer.heightAt(x, z), { paper: look.paper, physics, walk, heights: (x, z, r) => streamer.heightsNear(x, z, r),
      // The start waits for a landmark beside the player alone, the rest follow, printed off this thread. A capture run has
      // them all before its first frame, printed here.
      ...(document.body.classList.contains('capture') ? {} : { later: handedOff, worker: true, precompile: precompileHero,
        // Until the game is up the player stands at `start`: the camera is not there yet.
        focus: () => (!isUp ? start : director.drives ? director.view : focusPoint()),
        // Heroes built before he is placed are what his place is chosen on: only those that come after wait for him.
        // His own vehicles count as him: walls never go through them.
        bodies: () => (!isPlaced ? [] : [...(driving ? [] : [{ x: player.position.x, z: player.position.z, r: WALKER_RADIUS_M }]),
          ...[driving, ...ownVehicles()].flatMap((v) => (v ? [{ x: v.group.position.x, z: v.group.position.z, r: vehicleRadius(v) }] : []))]),
        waiting: (touches) => {
          const from = focusPoint();
          for (const v of ownVehicles()) {
            const p = v.group.position, r = vehicleRadius(v);
            // Left behind out of sight: it is put down on the nearest road the walls leave clear.
            if (Math.hypot(p.x - from.x, p.z - from.z) < OUT_OF_SIGHT_M || !touches(p.x, p.z, r)) continue;
            const spot = clearRoadSpot(v.type, p, (s) => !touches(s.x, s.z, r));
            if (spot) v.park({ x: spot.x, y: groundY(spot.x, spot.z), z: spot.z }, spot.yaw);
          }
        },
        budget: tier === 'lite' || ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) <= 4 ? PHONE_HERO_BYTES : DESKTOP_HERO_BYTES,
        clear: (touches) => {
          for (let i = vehicles.length - 1; i >= 0; i--) {
            const v = vehicles[i]!;
            if (v !== lastDriven && v !== startCar && !v.occupied && touches(v.group.position.x, v.group.position.z, vehicleRadius(v))) { v.dispose(); vehicles.splice(i, 1); }
          }
        } }) });
  }, manifest);
  const target = config.hero ? manifest.heroes[config.hero] : undefined;
  if (config.hero && !target) console.warn(`hero ${config.hero}: not in manifest`);
  // Live aircraft over the valley, the Tribhuvan airfield they use, and the layers switch that turns them on and off.
  const layers = loadLayers(storage, location.search);
  let airOn = layers.air;
  let air: AirTraffic | undefined;
  // The airfield is laid again when ground arrives under it, not whenever any tile anywhere does.
  const installAir = async (): Promise<void> => {
    const kit = await loadAir();
    const airfieldAt = kit.airfieldCentre();
    const made = new kit.AirTraffic(
      { scene, camera, paper: look.paper, materials: look.materials, heightAt: (x, z) => streamer.heightAt(x, z), loadedTiles: () => streamer.countNear(airfieldAt.x, airfieldAt.z, airfieldAt.radius + 800),
        terrain: () => streamer.heightsNear(airfieldAt.x, airfieldAt.z, airfieldAt.radius + 800) },
      { enabled: airOn, fixtureUrl: config.flights ? `${import.meta.env.BASE_URL}${config.flights.replace(/^\//, '')}` : undefined },
    );
    air = made;
    debug.air = made.debug;
    expose({ air: made });
  };
  if (!lean) await installAir(); else defer('air', 6, installAir);

  const o = tileOrigin(config.tile);
  const centre = new THREE.Vector3(o.x + TILE_SIZE_M / 2, 0, o.z + TILE_SIZE_M / 2);
  const hashView = parseHash(location.hash);
  // The landmarks, and a link's place: the camera hash wins for the view, `?place=` names where to open without one.
  // (The landmarks' code comes with the explore chunk, which a link that names a place loads first.)
  let exploreKit: ExploreKit | undefined;
  if (exploreNow) exploreKit = await loadExplore();
  let stops: Stop[] = exploreKit ? exploreKit.parseLandmarks(await loadHeroesJson()) : [];
  const placeAt = exploreKit ? exploreKit.resolvePlace(config.place, stops) : undefined;
  let exploreStart: View | undefined;
  if (!walkStart) {
    const anchorOf = target ? lonLatToLocal(target.lon, target.lat) : undefined;
    const at = hashView ?? (anchorOf ? { ...HOME_VIEW, x: anchorOf.x, z: anchorOf.z, dist: 300 }
      : config.spawn ? { ...HOME_VIEW, x: config.spawn.x, z: config.spawn.z, dist: 300 }
        : placeAt ? exploreKit!.placeView(placeAt)
          : resume.position ? { ...HOME_VIEW, x: resume.position.x, z: resume.position.z, dist: 500 }
            : config.tileGiven ? { ...HOME_VIEW, x: centre.x, z: centre.z, dist: 900 } : HOME_VIEW);
    exploreStart = clampView(at);
  }
  /** The launch that the link's ride names: the page starts there, so one place loads and the loading screen waits for the right tiles. */
  const launch = [...SAIL_LAUNCHES, ...GLIDE_LAUNCHES].find((l) => l.id === (config.ride as { launch?: string } | undefined)?.launch);
  /** The saved place of a player whose link started at a launch: the save keeps it until he steps off the ride. */
  let keptPlace = launch && resume.position ? { ...resume.position, vehicle: resume.vehicle ?? null } : undefined;
  // A hero target overrides tile centre and spawn: start just south of its anchor, facing it. The Explore view's centre is where the hero stands.
  const spawn = exploreStart ? { x: exploreStart.x, z: exploreStart.z } : launch ? launchXZ(launch) : target ? heroSpawn(target) : config.spawn ?? (placeAt ? exploreKit!.walkSpawn(placeAt) : undefined) ?? resume.position;
  const start = new THREE.Vector3(spawn?.x ?? centre.x, 200, spawn?.z ?? centre.z);
  // The hero's paper model (his cards are printed in the print worker before he is made). A start in Explore leaves him hidden:
  // its first frame is drawn without him, and he is made once that frame is out, or when the first step on foot asks.
  const heroNow = !lean || !exploreStart;
  const heroKitNow = heroNow ? await loadHeroKit() : undefined;
  await heroKitNow?.preparePuppet('hero', look.paper);
  // The ground under the hero's feet: the terrain and a paper hero's terraces and stairs; nowhere (undefined) until the tile under him is in.
  const walkGround = (x: number, z: number) => { const h = streamer.heightAt(x, z); return h === undefined ? undefined : Math.max(h - BASE_ELEVATION_M, heroes.surfaceAt(x, z) ?? -Infinity); };
  const walker = new KinematicWalker(walk, walkGround);
  const player = new Character(scene, walker, start, heroKitNow?.createPuppet('hero', look.paper));
  const ensureHero = once(async (): Promise<void> => {
    const kit = await loadHeroKit();
    if (player.puppet) return;
    await kit.preparePuppet('hero', look.paper);
    player.attachPuppet(kit.createPuppet('hero', look.paper));
  });
  if (!heroNow) defer('hero', 1, ensureHero); // the print queue puts his print ahead of every job that waits
  // the people's paper cards (the rider, the walkers on the street): asked for right after his, so the print worker has them before the vehicles' (it takes its jobs in the order they come)
  if (lean) defer('people', 2, async () => {
    const kit = await loadHeroKit();
    void kit.preparePuppet('rider', look.paper);
    for (const k of ['kurta', 'jeans', 'sari'] as const) void kit.preparePuppet(k, look.paper, true);
  });
  const input = new Input(renderer.domElement);
  const follow = new FollowCamera(camera, config.view);
  if (config.cameraLag !== undefined) follow.lagS = config.cameraLag;
  // The lead of the camera in a ride is motion the player did not ask for: reduced motion turns it off, and follows the setting when it changes.
  const calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : undefined;
  // The settings card's "Camera lead" and "Camera shake" win over the system once the player has chosen; `?shake=0` still turns the crash shake off.
  const setLead = (): void => { const m = motionNow(); follow.leadScale = m.lead ? config.cameraLead ?? 1 : 0; follow.shakeScale = m.shake && config.shake ? 1 : 0; };
  setLead();
  calm?.addEventListener('change', setLead);
  onSettings(setLead);
  const exploreInput = new ExploreInput(renderer.domElement);
  // The valley overview: the picture of the whole grid that is drawn wherever a tile is not in.
  const farField = new FarGate(async () => new (await import('./world/FarField.ts').catch(lose)).FarField(scene, config.worldBase, { maxSharp: tier === 'lite' ? 4 : 9, camera }));
  if (!lean) await farField.load(); // a test or a capture run has the far page where it always was
  addEventListener('online', () => { streamer.retry(); farField.retry(); heroes.prefetch(); }); // the network is back: the ground that did not come is asked for now
  // The paper sky, the far range (the valley rim and the Himalaya as a smooth surface cut into stepped card layers) and the named peaks: drawn in their own pass, loaded after the first frame and only when a low or high view needs them.
  let skyBackdrop: SkySystem | undefined;
  const installSky = async (): Promise<void> => {
    const { SkySystem: SkyCtor } = await loadSky();
    const made = new SkyCtor(config.worldBase, config.sky);
    skyBackdrop = made;
    look.post.backdrop = made.backdrop; look.post.overlay = made.tags;
    expose({ skyBackdrop: made });
  };
  if (!lean) await installSky(); else defer('sky', 5, installSky);
  follow.groundAt = (x, z) => groundAtView(x, z);
  /** A held camera target set by the hook's look(), cleared by restart(). */
  let held: { at: THREE.Vector3; dist: number } | null = null;
  // The camera stays out of buildings; the code comes with the driving chunk. A held view of the capture hook stands where it was asked to.
  let arm: FollowCamera['clearArm'];
  follow.clearArm = (cam, target, dt, snap) => (driveKit && !held ? (arm ??= driveKit.followArm(follow, walk, physics, () => driving?.tuning.length ?? 0))(cam, target, dt, snap) : undefined);
  const groundAtView = (x: number, z: number) => { const h = streamer.heightAt(x, z); return h === undefined ? farField.heightAt(x, z) : h - BASE_ELEVATION_M; };
  const director = new CameraDirector(camera, follow, { groundAt: groundAtView });
  director.aspect = innerWidth / innerHeight;
  // its own listener, from here on: a phone resizes the page while the game is still starting, before there is a director to tell
  addEventListener('resize', () => { director.aspect = innerWidth / innerHeight; });
  // The paper UI: tags (HUD), cards and menus (ui/). The sound and pause buttons act like their keys, by pointer.
  const uiQuery = new URLSearchParams(location.search);
  if (uiQuery.has('debug')) document.body.classList.add('debug');
  const slowmo = Number(uiQuery.get('slowmo'));
  if (slowmo > 1) document.documentElement.style.setProperty('--slow', String(Math.min(slowmo, 20)));
  const placeIndex = buildPlaceIndex(heroPlaces, zonesJson.circles);
  let controlsSeen = resume.controlsSeen === true;
  /** The first-run step still to do (none once the controls are seen). */
  let firstStep = controlsSeen ? undefined : resume.firstStep ?? 'move';
  let menus!: PaperMenus;
  /** The sky card: its own small chunk, after the first frame (or at once when the sky button is pressed before that). */
  let sky: SkyCard | undefined;
  const loadSkyCard = part((): Promise<SkyCard> => import('./ui/SkyCard.ts').then(({ SkyCard: Card }) => (sky = new Card(document.getElementById('paper-ui')!, {
    onLiveClock: () => clock.goLive(Date.now()),
    onPlayDay: () => clock.playDay(),
    onWeather: (m) => weather.setMode(m),
    onClearAir: (on) => weather.setClearAir(on),
  }))));
  await langReady;
  // the layers switch (air traffic), in the player's language
  new Layers(document.body, layers, (s) => { airOn = s.air; air?.setEnabled(s.air); }, storage);
  const hud = new Hud(document.getElementById('hud')!, {
    onPause: () => { menus.markPointer(); clock.togglePause(); },
    onSound: () => { audio.toggleMute(); },
    onSky: () => { menus.markPointer(); input.releasePointer(); void loadSkyCard().then((c) => c.set(!c.isOpen, 'pointer')); },
  });
  menus = new PaperMenus(document.getElementById('paper-ui')!, {
    onTogglePause: () => { clock.togglePause(); },
    onToggleSound: () => { audio.toggleMute(); },
  });
  // The mode bar (Walk, Drive, Sail, Fly) is in the first frame's interface: its tabs open what comes after it, and a tab pressed before then is kept.
  const modeBar = new ModeBar(document.getElementById('paper-ui')!);
  const cameraUi = new CameraUi(document.getElementById('hud')!, {
    onWalk: () => { menus.markPointer(); void toWalk(); },
    onExit: () => { menus.markPointer(); toExplore(); },
    onHome: () => { director.home(); },
    onNorth: () => { director.faceNorth(); },
  });
  // The landmark counter and the search and camera buttons are part of the HUD at the first frame; the cards they open come with the explore chunk.
  const tourSlugs = new Set(heroPlaces.filter((p) => p.tour !== false).map((p) => p.slug));
  const exploreHud = new ExploreHud(document.getElementById('hud')!, (resume.visited ?? []).filter((v) => tourSlugs.has(v)).length, tourSlugs.size);
  cameraUi.setMode(walkStart ? 'walk' : 'explore');
  menus.setCameraMode(walkStart ? 'walk' : 'explore');
  /** Mode-bar notice: a short line low on the screen ("No bank in reach"). */
  const say = (key: Key, vars?: Vars) => { drive?.pickers.say(key, vars); };
  if (!lean) await loadSkyCard(); else defer('sky card', 3, loadSkyCard);
  // ---- landmarks, the tour, search and Photo mode (explore/, ui/ExploreUi.ts), on the map camera's own fly-to and hash ----
  // They come in a chunk of their own: the first frame has no use for them. Until it is in, the keys that open them are kept and replayed.
  let tracker: VisitTracker | undefined;
  let tour: Tour | undefined;
  let places: PlaceSearch | undefined;
  let exploreUi: ExploreUi | undefined;
  let exploreFns: { capturePhoto(): HTMLCanvasElement; linkNow(): string } | undefined;
  let photoOn = false;
  let placeLatin = '';
  let shownVisits = 0;
  const stopBySlug = new Map<string, Stop>();
  /** On a paper landmark's terrace: a built surface under the point, near that landmark's anchor. */
  const onPlinth = (slug: string, x: number, z: number): boolean => {
    const s = stopBySlug.get(slug);
    return s !== undefined && heroes.surfaceAt(x, z) !== undefined && Math.hypot(s.x - x, s.z - z) < 160;
  };
  /** Something to do once the camera is the map camera again (a search from Walk, the tour started from Walk). `left`: how long it still waits, in seconds of the camera's own time, so that slow frames do not end the wait before the flight (#779). */
  let pendingExplore: { run: () => void; left: number } | undefined;
  const whenExplore = (run: () => void): void => {
    if (director.mode === 'explore' && !director.handingOff && !modeBusy) { run(); return; }
    pendingExplore = { run, left: 5 };
    if (director.mode === 'walk') toExplore();
  };
  // The keys of the search, the Landmarks card and Photo mode, pressed before their code has arrived.
  const EARLY_EXPLORE_KEYS = new Set(['Slash', 'KeyL', 'KeyC']);
  let earlyExploreKey: string | undefined;
  const noteEarlyKey = (e: KeyboardEvent): void => {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !EARLY_EXPLORE_KEYS.has(e.code)) return;
    const t = e.target;
    if (t instanceof HTMLElement && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
    earlyExploreKey = e.code;
  };
  if (lean) addEventListener('keydown', noteEarlyKey);
  /** The key pressed while the explore chunk was loading goes to its cards now, and to nothing else (the layers card listens for L too). */
  const replayEarlyKey = (): void => {
    removeEventListener('keydown', noteEarlyKey);
    const code = earlyExploreKey; earlyExploreKey = undefined;
    if (!code) return;
    const stop = (e: Event) => e.stopImmediatePropagation();
    addEventListener('keydown', stop, true); // registered after the cards' own capture listener, so it runs after it
    try { dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true, cancelable: true })); } finally { removeEventListener('keydown', stop, true); }
  };
  const installExplore = async (): Promise<void> => {
    const kit = exploreKit ?? await loadExplore();
    exploreKit = kit;
    if (stops.length === 0) stops = kit.parseLandmarks(await loadHeroesJson());
    const visits = new kit.VisitTracker(stops, resume.visited ?? []);
    const tourNow = new kit.Tour(kit.tourOrder(kit.tourStops(stops)));
    let search = new kit.PlaceSearch(kit.landmarkEntries(stops));
    for (const s of stops) stopBySlug.set(s.slug, s);
    const goTo = (e: Entry): void => whenExplore(() => {
      tourNow.end();
      const dist = e.kind === 'landmark' ? 220 : e.kind === 'place' ? 520 : 200;
      const to = { x: e.x, z: e.z, dist, tilt: 46, heading: director.view.heading };
      director.flyTo(photoOn ? kit.photoView(to) : to, kit.flySeconds(Math.hypot(e.x - director.view.x, e.z - director.view.z)));
    });
    const capturePhoto = (): HTMLCanvasElement => {
      const pr = renderer.getPixelRatio();
      // the frame is 1920 x 1080 whatever the window is: the page is drawn again at that size, then the window's size comes back
      renderer.setPixelRatio(1);
      look.setSize(kit.PHOTO_W, kit.PHOTO_H); director.aspect = kit.PHOTO_W / kit.PHOTO_H; director.apply(); applyLight(); render();
      const out = document.createElement('canvas');
      out.width = kit.PHOTO_W; out.height = kit.PHOTO_H;
      const ctx = out.getContext('2d')!;
      ctx.drawImage(renderer.domElement, 0, 0, kit.PHOTO_W, kit.PHOTO_H);
      kit.drawCreditStrip(ctx as unknown as StripContext, kit.PHOTO_W, kit.PHOTO_H, kit.creditText(placeLatin || 'Kathmandu Valley', clock.time), kit.hexRgba(look.post.o.shadowTint, 0.5));
      renderer.setPixelRatio(pr); look.setSize(innerWidth, innerHeight); director.aspect = innerWidth / innerHeight; director.apply(); applyLight(); render();
      return out;
    };
    const linkNow = (): string => {
      const sky = weather.mode === 'live' ? kit.presetFor(weather.state(Date.now())) : weather.mode;
      return kit.buildLinkUrl(`${location.origin}${location.pathname}`, location.search, { view: director.view, timeOfDay: clock.time, weather: sky }, stops);
    };
    const ui: ExploreUi = new kit.ExploreUi(document.getElementById('paper-ui')!, document.getElementById('hud')!, stops, {
      query: (q) => search.query(q),
      go: goTo,
      tourStart: (slug) => whenExplore(() => { ui.closeAll(); if (slug) tourNow.startAt(slug); else tourNow.start(director.view.x, director.view.z); }),
      tourEnd: () => tourNow.end(), tourPrev: () => tourNow.prev(), tourNext: () => tourNow.next(), tourPause: () => tourNow.togglePause(),
      photo: (on) => {
        if (on === photoOn) return;
        if (!on) { photoOn = false; ui.setPhoto(false); return; }
        whenExplore(() => {
          photoOn = true; tourNow.end(); ui.closeAll(); ui.setPhoto(true);
          // into the lens' range by a move, never a cut
          const v = kit.photoView(director.view);
          if (!kit.sameView(v, director.view)) director.flyTo(v, 0.5);
        });
      },
      save: () => {
        const name = kit.photoFileName(placeLatin || 'Kathmandu', clock.time);
        capturePhoto().toBlob((blob) => {
          if (!blob) { ui.say('say.photoFailed'); return; }
          const a = document.createElement('a');
          a.href = URL.createObjectURL(blob); a.download = name;
          document.body.append(a); a.click(); a.remove();
          setTimeout(() => URL.revokeObjectURL(a.href), 4000);
          ui.say('say.saved', { name });
        }, 'image/png');
      },
      copyLink: () => {
        const url = linkNow();
        history.replaceState(null, '', url.slice(location.origin.length)); // the address bar carries it too
        director.noteHash(location.hash);
        const done = () => ui.say('say.linkCopied');
        if (navigator.clipboard?.writeText) navigator.clipboard.writeText(url).then(done, () => ui.say('say.linkInBar'));
        else ui.say('say.linkInBar');
      },
      releasePointer: () => input.releasePointer(),
    }, exploreHud);
    ui.setProgress(new Set(visits.list()), visits.total);
    shownVisits = visits.count;
    tracker = visits; tour = tourNow; places = search; exploreUi = ui; exploreFns = { capturePhoto, linkNow };
    void startWait(kit.loadPlaces(config.worldBase), 'places').then((r) => {
      if (r.ok) { search = new kit.PlaceSearch([...kit.landmarkEntries(stops), ...r.entries]); places = search; ui.setIndexState('ready'); }
      else { console.warn(`places.json: ${r.reason}`); ui.setIndexState('missing'); }
    });
    replayEarlyKey();
    exploreHud.replay();
  };
  const onVisited = (s: Stop): void => {
    drive?.toaster.show({ id: Date.now(), tone: 'plain', text: s.name, detail: tr('toast.landmark', { a: tracker?.count ?? 0, n: tracker?.total ?? 0 }) });
  };
  if (!lean) await installExplore(); else defer('explore', 1, installExplore);
  // The minimap and full map show the same mission targets as the in-world markers.
  const missionMarkers: XZ[] = [];
  let markers: Markers | undefined;
  let missions: MissionSystem | undefined;
  const installMissions = (rt: MissionsRuntime) => {
    const pins = new rt.Markers(scene);
    markers = pins;
    missions = new rt.MissionSystem(rt.MISSIONS, {
      set(targets) { pins.set(targets); missionMarkers.length = 0; for (const t of targets) missionMarkers.push({ x: t.x, z: t.z }); },
    });
    menus.attachMissions(new rt.MissionCards(document.getElementById('paper-ui')!, { onAccept: (i) => { missions?.accept(i); }, markPointer: () => { menus.markPointer(); } }));
    if (window.__ktm) Object.assign(window.__ktm, { missions, markers });
    input.carry.delete('KeyJ');
  };
  if (lean && !missionsEarly) input.carry.add('KeyJ'); // J (the mission list) is kept until the missions are there
  if (missionsEarly) installMissions(missionsEarly);
  debug.workers = { prints: prints.totals, tiles: tileWork.totals };
  // Sound stays silent until the first key or pointer press (browser autoplay rule); its code loads then too. It is all paper: flaps, steps, a rumble, a felt piano.
  const audioBase = `${import.meta.env.BASE_URL}audio/`;
  const audio = new LazyAudio(async () => {
    const m = await import('./audio/Audio.ts').catch(lose);
    return { create: () => new m.GameAudio(audioBase), temples: () => new m.TempleSources() };
  });
  audio.armOnGesture();
  debug.audio = audio.state;
  streamer.onGesture = (g) => { audio.gesture(g); };
  /** The impact event of a crash of the driven vehicle: the sound listens here, and so can the camera and the haptics (`__ktm.impacts`). */
  const impacts = new ImpactBus();
  impacts.on((e) => { audio.impact(e.strength); debug.impacts = impacts.count; debug.impact = e.strength; });
  shakeOnImpacts(impacts, follow); // the chase camera shakes as much as its shakeScale lets it
  // Tiles and landmarks never move once they stand: their matrices are worked out once, and each is hidden as a whole while it (and the
  // shadow it throws) is out of view, so the renderer's passes do not visit its thousand meshes one by one.
  scene.matrixAutoUpdate = false;
  const cull = new GroupCull();
  const dynamicCull = new DynamicCull();
  /** The lens, for the traffic's level of detail: a vehicle a few pixels long is drawn as one mesh, or not at all. */
  const lens = { x: 0, y: 0, z: 0, focalPx: 1 };
  const trafficEye = () => { lens.x = camera.position.x; lens.y = camera.position.y; lens.z = camera.position.z; lens.focalPx = innerHeight / 2 / Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2); return lens; }; // as focalPx in vehicles/vehicleLod.ts, which is in the late chunk
  streamer.onPlace = (g) => { freezeStatic(g); cull.add(g); };
  streamer.onRemove = (g) => cull.remove(g);
  const toLight = new THREE.Vector3();
  const placeHeroes = () => {
    for (const g of heroes.groups().values()) if (!cull.has(g)) { freezeStatic(g); cull.add(g); }
    for (const g of cull.roots()) if (g.name.startsWith('hero:') && !g.parent) cull.remove(g);
  };
  // Minimap and full map: their code loads after the first frame; M is kept until the map is there.
  const waypoint = new Waypoint();
  let minimap: Minimap | undefined;
  let mapScreen: MapScreen | undefined;
  let route: RouteTracker | undefined;
  const installMaps = async (): Promise<void> => {
    const kit = await loadMaps();
    route = new kit.RouteTracker();
    minimap = new kit.Minimap(document.body);
    mapScreen = new kit.MapScreen(document.body, manifest, await loadHeroesJson(), (p) => { if (p) waypoint.set(p.x, p.z); else waypoint.clear(); }, (p) => { drive?.driveHere(p); });
    input.carry.delete('KeyM');
    expose({ minimap, mapScreen, route });
  };
  // The reporting code, the lost-context watcher (it saves, then the paper card asks for a reload, which resumes here) and the card ride in the maps chunk.
  const installErrors = async (): Promise<void> => { (await loadUi()).installErrors(trap, () => ({ mode: debug.mode, x: focus.x, z: focus.z }), renderer.domElement, () => writeSave(storage, snapshot())); };
  if (!lean) await installErrors(); else defer('errors', 3, installErrors);
  if (lean) input.carry.add('KeyM');
  if (!lean) await installMaps(); else defer('maps', 2, installMaps);

  let ringLv: 0 | 1 | 2 = exploreStart ? ringLevel(exploreStart.dist) : 0;
  let ringWant = ringLv, ringWantSince = 0;
  const RING_SETTLE_MS = 450;
  // A player's first frame waits for the tile under the view alone, drawn from its LOD-1 variant (a light file of block masses)
  // when it has one; the rest of the ring's variants stream in around it, then the full tiles (nearest first), each rising in
  // its variant's place. A test or a capture run waits for the whole full-detail ring, so its frames do not depend on timing.
  // A start on foot waits for its full tiles and needs no variants first; they join once the first frame is up.
  streamer.previews = lean && Boolean(exploreStart);
  streamer.landmarks = new Set(Object.values(manifest.heroes).map((h) => h.tile as TileId));
  // The rest of the ring is held back until the first frame is out: until then the one tile has the network and the thread to itself.
  let releaseTiles = (): void => {};
  if (exploreStart && lean) streamer.hold(new Promise<void>((r) => { releaseTiles = r; }));
  if (lean) propsGate.budgetMs = 8;
  if (boot) {
    // What the first view shows is what the loading screen waits for (`startSet.ts`): those tiles come first and together, at the detail the ring wants, standing the moment they are in.
    const c = tileIndexAt(start.x, start.z);
    const ring = desiredTiles(c, ringLv);
    const set = exploreStart ? startSetOf(ring, exploreStart, innerWidth / innerHeight)
      : new Set([...ring.keys()].filter((id) => { const t = parseTileId(id); return Math.max(Math.abs(t.i - c.i), Math.abs(t.j - c.j)) <= 2; }));
    streamer.startSet(set); startIds = [...set];
    streamer.holdRest(new Promise<void>((r) => { releaseRest = r; }));
    streamer.previewRing = false; // the first frame stands on the tile under the view's variant, the rest of the ring goes straight to its full files
    streamer.standing = true; loader.priority = 'high';
    for (const id of startIds) boot.progress.expect(`tile:${id}`, TILE_KB[ring.get(id)!] * 1024);
    boot.progress.expect('range', 230 * 1024); boot.progress.expect('audio', 24 * 1024);
    streamer.onTileIn = (t) => { boot.progress.finish(`tile:${t.id}`); boot.render(); };
  }
  // A link that starts in a vehicle, in an activity or in a ride has the vehicles' code before the first frame; a test or a capture run always does.
  if (driveNow) driveKit = await loadDrive();
  await streamer.update(start, exploreStart && lean ? 'preview' : true, ringLv);
  performance.mark('ktm:first-tile');
  street?.props.restart(start, propsGate.budgetMs); // the first tiles pop up around the start, nearest first; a player's first frame bakes only the nearest few props (the street fills in over the next frames)
  // A player's first frame does not wait for every print: the tile's own are painted with it, the rest one per idle moment once the world is up.
  if (!lean) await look.buildings.prewarm(); // every print painted under the loading screen: no baking hitch later while the camera moves
  performance.mark('ktm:prewarm');
  // A player's first frame does not wait for the vehicle cards: they are built one per idle moment once the world is up.
  // A test or a capture run builds them first, as before, so the traffic it sets out prints nothing on the spot; with no
  // print worker on, they are printed a slice of the main thread at a time (the page keeps answering).
  if (config.traffic && !lean) await driveKit!.prewarmVehicles(look.paper, driveKit!.tunings.vehicles);
  performance.mark('ktm:vehicles');
  // Paper heroes first: their terraces and stairs are surfaces a start may stand on, and their colliders join the first physics step.
  // A player's visit asks for them when the first frame is out (the loop, and the loading screen before it goes): their code is not the first frame's.
  renderer.domElement.addEventListener('webglcontextrestored', () => heroes.reprint());
  if (!lean) await heroes.update(streamer.loaded());
  // Without an explicit spawn, start on the street node nearest the tile centre rather than inside a block.
  // The street view then looks down the longest road leaving that node.
  const anchor = target ? lonLatToLocal(target.lon, target.lat) : undefined;
  const lookAt = anchor ? new THREE.Vector3(anchor.x, 0, anchor.z) : centre.clone();
  // A resumed session faces the way it was facing when saved.
  if (!target && !config.spawn && resume.position) {
    const h = resume.position.heading;
    lookAt.set(start.x + Math.sin(h) * RESUME_LOOK_M, 0, start.z + Math.cos(h) * RESUME_LOOK_M);
    player.heading = h;
    follow.yaw = h + Math.PI; // on foot the orbit camera starts behind the player
  }
  const nav = streamer.loaded().get(config.tile)?.nav;
  if (!spawn && nav) {
    let best = Infinity; let startId = '';
    // Foot-class edges (lanes 0) are in the graph for pedestrians; the start stays on a street.
    const streetNodes = new Set<string>();
    for (const e of nav.edges) if (e.lanes > 0) { streetNodes.add(e.from); streetNodes.add(e.to); }
    for (const n of nav.nodes) {
      if (streetNodes.size > 0 && !streetNodes.has(n.id)) continue;
      const d = (o.x + n.x - centre.x) ** 2 + (o.z + n.z - centre.z) ** 2;
      if (d < best) { best = d; startId = n.id; start.x = o.x + n.x; start.z = o.z + n.z; }
    }
    const byId = new Map(nav.nodes.map((n) => [n.id, n]));
    let longest = 0;
    for (const e of nav.edges) {
      if (e.lanes === 0) continue;
      const other = e.from === startId ? e.to : e.to === startId ? e.from : undefined;
      const n = other ? byId.get(other) : undefined;
      if (!n) continue;
      const d = (o.x + n.x - start.x) ** 2 + (o.z + n.z - start.z) ** 2;
      if (d > longest) { longest = d; lookAt.set(o.x + n.x, 0, o.z + n.z); }
    }
  }
  const groundY = (x: number, z: number) => Math.max((streamer.heightAt(x, z) ?? BASE_ELEVATION_M) - BASE_ELEVATION_M, heroes.surfaceAt(x, z) ?? -Infinity);
  // A fresh start on foot faces down the street, with the orbit camera behind the character.
  if (!target && !resume.position && !debugMission.lookAt && !config.vehicle) {
    player.heading = yawTowards(start, lookAt);
    follow.yaw = player.heading + Math.PI;
  }
  if (debugMission.lookAt && !target) lookAt.set(debugMission.lookAt.x, 0, debugMission.lookAt.z);
  if (debugMission.lookAt && !target && !config.vehicle) {
    // On foot, face the first mission target so its marker is in view.
    player.heading = yawTowards(start, lookAt);
    follow.yaw = player.heading + Math.PI;
  }

  // Ambient traffic drives the nav graph stitched from the lod-0 tiles; it is re-synced with the streamer every frame.
  const graph = new NavGraph();
  const navTiles = () => [...streamer.loaded().values()].filter((t) => t.lod === 0);
  graph.sync(navTiles());
  // Where a player is put down: on a street or a path, never inside a landmark or under its roofs.
  const covered = landmarkCover(manifest.heroes);
  const streetSpot = (x: number, z: number, heading: number, taken = covered) =>
    snapToStreet(x, z, navTiles().flatMap((t) => (t.nav ? [{ origin: tileOrigin(t.id), nodes: t.nav.nodes, edges: t.nav.edges }] : [])), heading, taken);
  // A start inside a landmark moves out and faces it. A saved spot may be the map view's, on a landmark's anchor: it moves
  // only from inside the walls, so that one reached on foot stays.
  if (walkStart && covered(start.x, start.z, spawn !== undefined && spawn === resume.position)) {
    const at = streetSpot(start.x, start.z, 0);
    start.x = at.x; start.z = at.z;
    player.heading = Math.PI - (at.heading * Math.PI) / 180;
    follow.yaw = player.heading + Math.PI;
  }
  // A walk that a link or a pick begins moves to where the camera can see him (`walkStart.ts`).
  const startHost = { walk, ground: groundY, covered, streamer, heroes: manifest.heroes };
  const betterStart = (at: { x: number; z: number; heading: number }, dist: number, tilt: number) =>
    lazyStart(() => import('./camera/walkStart.ts'), startHost, at, dist, tilt);
  if (walkStart && (target || placeAt) && !startVehicle) {
    const at = await betterStart({ x: start.x, z: start.z, heading: headingOfYaw(follow.yaw) }, follow.dist, follow.pitch);
    if (at) {
      start.x = at.x; start.z = at.z;
      player.heading = Math.PI - (at.heading * Math.PI) / 180;
      follow.yaw = player.heading + Math.PI;
    }
  }
  // The traffic, the people, the vehicles and the Drive interface come with the vehicles' chunk (`driveKit`): before the first frame
  // for a link that starts in a vehicle and for a test or a capture run, else just after it.
  let traffic: Traffic | undefined;
  const makeTraffic = () => {
    if (!config.traffic) return;
    const K = driveKit!;
    traffic = new K.Traffic(scene, physics, graph, K.tunings.vehicles, { ...K.rushHour(() => clock.time), max: quality.maxTraffic, paper: look.paper, cull: dynamicCull, eye: trafficEye, groundY: (x, z) => { const h = streamer.heightAt(x, z); return h === undefined ? undefined : h - BASE_ELEVATION_M; } });
    traffic.update(0, start);
    expose({ traffic });
  };
  if (driveKit) makeTraffic();

  // Pedestrians walk the same graph (road edges and foot-class edges), denser in `*-core` zones, and start at ped_spawn props.
  const terrainY = (x: number, z: number) => { const h = streamer.heightAt(x, z); return h === undefined ? undefined : h - BASE_ELEVATION_M; };
  // The street's living things (pigeons, a dog, a cow, kites, moths, incense), all paper.
  const makeLife = (records?: Awaited<ReturnType<typeof prints.prepare>>): void => {
    if (!streetKit || !street || life) return;
    const kit = streetKit;
    const build = () => new kit.StreetLife(scene, camera, look.materials, street!.props, graph, terrainY, look.lights.key, (x, z) => streamer.printedGroundAt(x, z));
    life = records?.length ? prints.replay(records, build).result : build(); // the pigeons' and kites' cards were drawn in the print worker: the build here only assembles them
    expose({ life });
  };
  makeLife();
  // A player's street comes just after the first frame, the last of the late parts that show: its setup is the heaviest (a long task on a phone), and the controls come before it.
  if (lean) {
    defer('street', 8, async () => { flyers ??= prints.prepare({ kind: 'streetFlyers' }); buildStreet(await loadStreet(), director.drives ? exploreTarget() : focusPoint()); });
    // the creatures (pigeons, kites, moths) are assembled from cards the print worker drew, the last of the late parts, after the street they walk on
    defer('life', 10, async () => { await loadStreet(); for (let i = 0; i < 400 && !street; i++) await nextTask(); await nextTask(); makeLife(await (flyers ??= prints.prepare({ kind: 'streetFlyers' }))); });
  }
  let peds: Pedestrians | undefined;
  let pedSpawnVersion = -1;
  const syncPedSpawns = () => {
    if (!peds || pedSpawnVersion === graph.version) return;
    pedSpawnVersion = graph.version;
    peds.setSpawnPoints(navTiles().flatMap((t) => {
      const to = tileOrigin(t.id);
      return (t.props?.props ?? []).filter((p) => p.type === 'ped_spawn').map((p) => ({ x: to.x + p.x, z: to.z + p.z }));
    }));
  };
  const makePeds = () => {
    if (!config.peds) return;
    const K = driveKit!;
    crowdBatch = new K.PuppetBatch(scene, K.FIGURE_POOL_DEFAULT);
    crowdBatch.precompile = precompile;
    peds = new K.Pedestrians(scene, graph, { groundY: terrainY, zoneOf: (id) => streamer.loaded().get(id)?.meta.zone, max: quality.maxPeople, paper: look.paper, batch: crowdBatch });
    syncPedSpawns();
    peds.update(0, start);
    expose({ peds });
  };
  if (driveKit) makePeds();

  // Parked vehicles at the taxi_spawn props of the loaded lod-0 tiles, else one of each type near the spawn.
  const spawnParked = async () => {
    const K = driveKit!;
    const spawnTiles = [...streamer.loaded().values()].flatMap((t) => (t.lod === 0 && t.props ? [{ origin: tileOrigin(t.id), props: t.props.props }] : []));
    const spawns = propSpawns(spawnTiles, start);
    const spawnList = spawns.length > 0 ? spawns : fallbackSpawns(start, lookAt);
    await Promise.all([...new Set(spawnList.map((s) => s.type))].map((type) => K.prepareVehicleType(type, look.paper, K.tunings.vehicles[type]))); // their cards, printed in the print worker
    for (const s of spawnList) {
      vehicles.push(new K.Vehicle(scene, s.type, K.tunings.vehicles[s.type], new THREE.Vector3(s.x, groundY(s.x, s.z), s.z), s.yaw, look.paper));
    }
  };
  // The first frame stands on the tile's LOD-1 variant, which has no props: the parked vehicles are set out once the full tile
  // is in (the player is in Explore until then, and Walk waits for that tile).
  const startTile = (() => { const c = tileIndexAt(start.x, start.z); return inGrid(c.i, c.j) ? tileId(c.i, c.j) : undefined; })();
  const parkLater = startTile !== undefined && streamer.loaded().get(startTile)?.preview === true;
  const park = parkedOnce(spawnParked, () => (parkLater ? streamer.whenFull(startTile!) : undefined));
  if (!parkLater) await park(driveKit !== undefined);

  if (driveKit && config.garage.length > 0) {
    // the roster line-up: one parked vehicle of each named type in a row across the view
    const K = driveKit;
    const kinds = config.garage.map((type) => ({ type, width: K.tunings.vehicles[type].width }));
    await Promise.all([...new Set(config.garage)].map((type) => K.prepareVehicleType(type, look.paper, K.tunings.vehicles[type])));
    for (const s of lineupSpawns(start, lookAt, kinds)) vehicles.push(new K.Vehicle(scene, s.type, K.tunings.vehicles[s.type], new THREE.Vector3(s.x, groundY(s.x, s.z), s.z), s.yaw, look.paper));
  }

  // What stops the hero on foot besides walls: the cars of the traffic and the vehicles parked or left standing.
  walk.boxes = (x, z, r) => {
    const out = traffic ? traffic.boxesNear(x, z, r) : [];
    for (const v of vehicles) {
      const p = v.group.position, reach = r + v.tuning.length / 2;
      if (v.occupied || Math.abs(p.x - x) > reach || Math.abs(p.z - z) > reach) continue;
      out.push({ x: p.x, z: p.z, yaw: v.yaw, halfWidth: v.tuning.width / 2, halfLength: v.tuning.length / 2, top: p.y + v.tuning.height / 2 });
    }
    return out;
  };

  let driving: Vehicle | null = null;
  /** Puts the driven vehicle's small prints back (paper/phonePrints.ts). */
  let smallAgain: (() => void) | undefined;
  let spots: ReturnType<DriveKit['vehicleSpots']> | undefined;
  /** Where vehicles are put down (`vehicles/spots.ts`), made once the driving code is in. */
  const vehicleSpots = () => (spots ??= driveKit!.vehicleSpots(graph, walk, groundY, driveKit!.tunings.vehicles));
  /** Everything is in place to sit in `v`: it has its body. `felt`: the player pressed E, so the door sounds and the body dips (not when the game seats him). */
  const enter = (v: Vehicle, felt = false) => {
    driving = v; lastDriven = v; v.occupied = true;
    player.setActive(false);
    // The figure sits on the vehicle's seat node (the rider's hip on a motorbike) and rolls with the body.
    player.setDriving(v.seatFrame, driveKit!.seatOffset(v.type), seatKind(v.type));
    follow.setMode('drive');
    smallAgain?.(); smallAgain = useFullPrints(v.group); // it fills the screen now: its own prints in full
    if (felt) { v.dip('enter'); audio.door('enter'); }
  };
  /** A vehicle gets its physics body: the physics chunk is loaded first if it has not been (a moment the first time, none when the walk up to the vehicle preloaded it). */
  const embody = async (v: Vehicle): Promise<void> => {
    if (v.hasBody) return;
    physics.setFocus(v.group.position.x, v.group.position.z); // the ground and the walls round it come first
    await physics.ready();
    v.attach(physics);
  };
  let entering = false;
  /** The interact key beside a vehicle: sit in it as soon as it has a body. */
  const enterWhenReady = async (v: Vehicle): Promise<void> => {
    if (entering) return;
    entering = true;
    try { await embody(v); if (!driving && !v.occupied && vehicles.includes(v)) enter(v, true); } finally { entering = false; }
  };
  /**
   * The one place where a player who gets off is put on foot: at the first of `places` outside walls, else beside them or on
   * a street (`getOffSpot`). `y` is the height of the first place; elsewhere, and without it, he stands on the ground.
   */
  const putOnFoot = (yaw: number, y: number | undefined, ...places: [{ x: number; z: number }, ...{ x: number; z: number }[]]) => {
    // a place a wall leaves free, with a real way out; the street is asked for one too
    const { blocked, shutIn } = driveKit!.footTests(walk, groundY, covered);
    const street = (x: number, z: number) => streetSpot(x, z, 0, (a, b, walls) => covered(a, b, walls) ?? (shutIn(a, b) ? { x: a, z: b } : undefined));
    const s = driveKit!.getOffSpot(covered, blocked, shutIn, street, yaw, ...places);
    player.teleport(s.x, (s.moved || y === undefined ? groundY(s.x, s.z) : y) + CAPSULE_LIFT_M, s.z);
    player.heading = s.yaw;
    player.setActive(true);
    follow.setMode('foot', s.yaw);
  };
  const exit = (v: Vehicle, felt = false) => {
    const p = v.exitPoint(), c = v.group.position;
    v.occupied = false; driving = null;
    smallAgain?.(); smallAgain = undefined;
    player.setDriving(null);
    putOnFoot(v.yaw, p.y, p, { x: 2 * c.x - p.x, z: 2 * c.z - p.z }); // the right side, else the left
    if (felt) { v.dip('exit'); audio.door('exit'); }
  };
  // ---- Sail and Fly: the other ways to get about ---------------------------------------------------------------
  // Their code (the boats, the pigeon and the glider, the water they row on, the perches) is the rides chunk: it loads after the
  // first frame, or at once when a ride is asked for first.
  const ZERO = new THREE.Vector3();
  let ridesKit: RidesKit | undefined;
  let water: WaterField | undefined;
  let perches: PerchField | undefined;
  let pigeons: Pigeons | undefined;
  let skyNow: Sky | undefined;
  const ensureRides = once(async (): Promise<RidesKit> => {
    const R = await loadRides();
    const field = new R.WaterField();
    field.outlet = lonLatToLocal(85.2985, 27.6135); // where the Bagmati leaves the valley: rivers run toward it
    water = field;
    perches = new R.PerchField();
    pigeons = config.pigeons ? new R.Pigeons(scene, look.paper, perches) : undefined;
    if (pigeons) pigeons.onRig = (g) => dynamicCull.add(g, 1.5, 1);
    skyNow = R.makeSky(groundY, 12);
    ridesKit = R;
    return R;
  });
  const waterSeen = new Map<string, Float32Array>();
  const syncWater = () => {
    if (!water) return;
    for (const [id, t] of streamer.loaded()) {
      if (t.waterTris.length === 0 || waterSeen.get(id) === t.waterTris) continue;
      water.setTile(id, t.waterTris); waterSeen.set(id, t.waterTris);
    }
    for (const id of [...waterSeen.keys()]) if (!streamer.loaded().has(id as never)) { water.removeTile(id); waterSeen.delete(id); }
  };
  const perchSources = new Set<string>();
  const syncPerches = () => {
    const R = ridesKit, field = perches;
    if (!R || !field) return;
    for (const [id, t] of streamer.loaded()) {
      const key = `t:${id}`;
      if (t.lod !== 0 || !t.built || perchSources.has(key)) continue;
      const to = tileOrigin(t.id);
      const tall = t.built.grouping.groups.filter((g) => g.height >= 5 && g.radius >= 2.5).map((g) => ({ cx: g.cx, cz: g.cz, baseY: groundY(to.x + g.cx, to.z + g.cz), height: g.height, radius: g.radius }));
      field.set(key, R.perchesFromRoofs(tall, to.x, to.z, 60));
      perchSources.add(key);
    }
    for (const [slug, g] of heroes.groups()) {
      const key = `h:${slug}`;
      if (perchSources.has(key)) continue;
      field.set(key, R.perchesFromTemple(g));
      perchSources.add(key);
    }
    for (const key of [...perchSources]) {
      const live = key.startsWith('t:') ? streamer.loaded().get(key.slice(2) as never)?.built !== undefined : heroes.groups().has(key.slice(2));
      if (!live) { field.remove(key); perchSources.delete(key); }
    }
  };

  let sailing: SailSession | null = null;
  let flight: PigeonSession | GliderSession | null = null;
  /** True while a mode change is under way (tiles streaming in at the far end): keys and presses wait. */
  let busy = false;
  /** Where the world should be streamed while the player is being taken somewhere. */
  let travel: THREE.Vector3 | null = null;
  const lastFoot = new THREE.Vector3();
  let rideSeed = 1;
  /** The valley's thermals are the same on every flight: seeded by the world, not the session. */
  const THERMAL_SEED = 7;
  let landedFor = 0;
  const rideVec = new THREE.Vector3();
  const ridePos = (): THREE.Vector3 | null => sailing ? rideVec.copy(sailing.rig.root.position) : flight ? (() => { const p = flight.pose; return rideVec.set(p.x, p.y, p.z); })() : null;
  const rideYaw = (): number | undefined => sailing ? sailing.sim.yaw : flight ? flight.pose.yaw : undefined;

  const enterFoot = (x: number, z: number, yaw: number) => {
    keptPlace = undefined; // off the ride: the save follows him from here
    putOnFoot(yaw, undefined, { x, z });
    follow.dist = DIORAMA_DIST_M;
    follow.snap();
  };
  /** Step ashore at the nearest bank. With `force`, a boat with no bank in reach is left where it is. */
  const endSail = (force = false): boolean => {
    const s = sailing; if (!s) return true;
    const shore = ridesKit!.findShore(water!, s.sim.x, s.sim.z, s.sim.yaw);
    if (!shore && !force) { say('say.noBank'); return false; }
    const p = shore ?? { x: s.sim.x, z: s.sim.z };
    sailing = null; s.dispose();
    player.setDriving(null);
    enterFoot(p.x, p.z, s.sim.yaw);
    return true;
  };
  const endFlight = () => {
    const f = flight; if (!f) return;
    const p = f.pose;
    flight = null; f.dispose(); landedFor = 0;
    if (f.kind === 'glider') player.setDriving(null); else player.mesh.visible = true;
    enterFoot(p.x, p.z, p.yaw);
  };
  const leaveAll = (force = true): boolean => {
    if (driving) exit(driving);
    if (sailing && !endSail(force)) return false;
    endFlight();
    return true;
  };
  /** Keep the world streaming at a far launch while the player is taken there. */
  const toLaunch = async (at: XZ) => {
    travel = new THREE.Vector3(at.x, 0, at.z);
    player.setActive(false);
    await streamer.update(travel, true);
    // A link to a launch whose ground did not come: the page starts again without the ride, at the usual start.
    if (loading && streamer.heightAt(at.x, at.z) === undefined) {
      const url = new URL(location.href);
      for (const k of ['sail', 'fly', 'launch']) url.searchParams.delete(k); // by name as read, also when the link spells it in code
      location.replace(url.href);
      await new Promise(() => {});
    }
    await heroes.update(streamer.loaded(), at);
    syncWater(); syncPerches();
  };
  const startSail = async (boat: BoatKind, launchId: string) => {
    const R = await ensureRides();
    const l = SAIL_LAUNCHES.find((s) => s.id === launchId); if (!l) return;
    leaveAll();
    lastFoot.copy(player.position);
    const at = launchXZ(l);
    await toLaunch(at);
    const st = R.waterStart(water!, at);
    travel = null;
    if (!st) { player.setActive(true); enterFoot(lastFoot.x, lastFoot.z, player.heading); say('say.noWater', { place: l.name }); return; }
    const s = new R.SailSession(scene, boat, water!, st, rideSeed++, look.paper, (x, z) => groundY(x, z));
    sailing = s;
    player.setDriving(s.rig.seatFrame, ZERO, 'car');
    player.teleport(st.x, groundY(st.x, st.z) + CAPSULE_LIFT_M, st.z);
    follow.setMode('sail', st.yaw); follow.yaw = st.yaw + Math.PI; follow.dist = R.SAIL_VIEW.dist; follow.pitch = R.SAIL_VIEW.pitch; follow.snap();
  };
  const startFlight = (f: PigeonSession | GliderSession, yaw: number, view: { dist: number; pitch: number }) => {
    flight = f; landedFor = 0;
    follow.setMode('fly', yaw); follow.yaw = yaw + Math.PI; follow.dist = view.dist; follow.pitch = view.pitch; follow.snap();
  };
  /** The pigeon: from where the player stands, or perched on the nearest temple tier (or roof) to `at`. */
  const startPigeon = async (at?: XZ, facing?: number) => {
    const R = await ensureRides();
    leaveAll();
    lastFoot.copy(player.position);
    const yaw = facing ?? player.heading;
    const field = perches!;
    const perch: Perch | null = at ? (field.near(at.x, at.z, 400).find((p) => p.kind === 'tier') ?? field.near(at.x, at.z, 400)[0] ?? null) : null;
    const x = perch?.x ?? player.position.x, z = perch?.z ?? player.position.z;
    const y = perch?.y ?? groundY(x, z) + 3;
    player.setActive(false);
    player.mesh.visible = false;
    startFlight(new R.PigeonSession(scene, look.paper, { x, y, z, yaw }, perch), yaw, R.FLIGHT_VIEW.pigeon);
  };
  /** The paraglider from a hill launch, or (a review frame) already aloft at `air`: a point, its height above the ground and a heading. */
  const startGlider = async (launchId: string, air?: { x: number; z: number; agl: number; yaw: number }) => {
    const R = await ensureRides();
    const l = GLIDE_LAUNCHES.find((s) => s.id === launchId);
    if (!l && !air) return;
    leaveAll();
    lastFoot.copy(player.position);
    const at = air ?? launchXZ(l!);
    await toLaunch(at);
    travel = null;
    const sky = R.makeSky(groundY, clock.time);
    const yaw = air ? air.yaw : R.downhillYaw(sky.gradient(at.x, at.z), player.heading);
    const g = new R.GliderSession(scene, look.paper, { x: at.x, y: groundY(at.x, at.z) + (air ? air.agl : 1.4), z: at.z, yaw }, THERMAL_SEED, groundY);
    player.setDriving(g.rig.seatFrame, ZERO, 'car');
    player.teleport(at.x, groundY(at.x, at.z) + CAPSULE_LIFT_M, at.z);
    startFlight(g, yaw, R.FLIGHT_VIEW.glider);
  };

  // ---- Explore <-> Walk -----------------------------------------------------------------------------------------
  // Ahead of the rides: a link that starts a ride runs `doAction` before the frame loop, and it needs these made by then.
  let modeBusy = false;
  let queuedMode: 'walk' | 'explore' | undefined;
  /** Drive, Sail and Fly presses that are putting the hero down: a vehicle starts where the player pointed, so his start does not move, also when Walk is pressed meanwhile. */
  let drops = 0;
  const showMode = (m: 'explore' | 'walk') => {
    cameraUi.setMode(m); menus.setCameraMode(m);
    // A manual reload comes back as the Reload button does: on foot where the walker is, or in the view (#788).
    if (lean) history.replaceState(history.state, '', reloadUrl(location.href, m === 'walk'));
  };
  /** The address still names the spot of the link this visit started from on foot or in a vehicle, and a reload would go back there (#804). A mission link stays: a reload starts its mission again. */
  let atLink = lean && walkStart && !resume.position && !config.mission;
  /** The hero is not in the world: hidden, off the physics, the mouse free for dragging. */
  const heroAway = () => { player.setActive(false); player.mesh.visible = false; input.lockEnabled = false; input.releasePointer(); };
  /** Walk: the hero is dropped at the ground under the view's centre and the camera moves in behind him. */
  const toWalk = async (): Promise<void> => {
    if (director.mode !== 'explore') return;
    pendingExplore = undefined; // back on foot: what waited for the map camera is not wanted any more
    if (modeBusy || director.flying) { queuedMode = 'walk'; return; }
    modeBusy = true;
    try {
      const v = { ...director.view };
      // the full-detail ring under the view comes first: he must have ground to land on
      ringLv = 0;
      await streamer.update(new THREE.Vector3(v.x, 0, v.z), lean ? 'nearest' : true, 0);
      // The tile under the view is in; the tiles within reach of the spot he is set down on (the street he snaps to may be across a tile edge) follow before he is placed.
      if (lean) await streamer.around(v.x, v.z, WALK_REACH_M);
      await heroes.update(streamer.loaded());
      await ensureHero(); // he is made by now unless the first step on foot comes within a moment of the first frame
      if (director.mode !== 'explore' || director.flying) return;
      const gy0 = groundY(v.x, v.z);
      // he stands on the nearest street or path when the point under the centre is inside a block
      const street = streetSpot(v.x, v.z, v.heading);
      const better = drops ? undefined : await betterStart(street, WALK_DEFAULT_DIST_M, WALK_DEFAULT_TILT_DEG);
      if (director.mode !== 'explore' || director.flying) return;
      const at = better ?? street;
      const gy = better || street.moved > 0 ? groundY(at.x, at.z) : gy0;
      player.teleport(at.x, gy + CAPSULE_LIFT_M, at.z);
      player.heading = Math.PI - (at.heading * Math.PI) / 180; // faces the way the camera looks, turned to the lane when he was moved onto one
      player.mesh.visible = true; player.setActive(true);
      input.lockEnabled = true; exploreInput.cancel();
      showMode('walk');
      director.beginWalk({ x: at.x, y: gy + 0.9, z: at.z, heading: at.heading });
    } finally { modeBusy = false; }
  };
  /**
   * Explore -> Walk (Drive, Sail and Fly all start with the hero on the ground). With `landed` it waits for the camera's hand-off to
   * land; without, only until the hero stands on the ground (the camera is still on its way to him).
   */
  const ensureWalk = async (landed = true): Promise<void> => {
    if (director.mode !== 'explore') return;
    drops++;
    try {
      await toWalk();
      for (let i = 0; i < 250 && (director.mode === 'explore' || modeBusy || (landed && director.flying)); i++) {
        await new Promise<void>((r) => setTimeout(r, 40));
        if (director.mode === 'explore' && !director.flying && !modeBusy && !queuedMode) await toWalk();
      }
    } finally { drops--; }
  };
  /** Exit: the camera moves back out to the map camera over the same spot and heading. */
  const toExplore = (): void => {
    if (director.mode !== 'walk') return;
    if (director.flying) { queuedMode = 'explore'; return; }
    if (sailing || flight) { say(flight ? 'say.stepOutFirst' : 'say.ashoreFirst', { k: keymap.capOf('KeyE') }); return; }
    if (driving) exit(driving);
    input.lockEnabled = false; input.releasePointer();
    showMode('explore');
    director.beginExplore(() => { if (director.mode === 'explore') heroAway(); });
  };

  const doAction = async (a: Action): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      if (a.kind !== 'walk') await ensureWalk(); // from the free camera the hero is dropped first
      if (a.kind === 'walk') leaveAll(false);
      else if (a.kind === 'sail') await startSail(a.boat, a.launch);
      else if (a.flight === 'pigeon') await startPigeon();
      else await startGlider(a.launch);
    } finally { busy = false; travel = null; }
  };
  const stepFlight = (dt: number, axes: DriveAxes) => {
    const f = flight; if (!f) return;
    if (f.kind === 'pigeon') f.update(dt, axes, skyNow!, perches!); else f.update(dt, axes, skyNow!);
  };

  /** Where the start vehicle stood with its body: the capture hook's restart puts it back there. */
  let startCarPose: ReturnType<Vehicle['pose0']> | undefined;
  if (startVehicle) {
    const K = driveKit!;
    await K.prepareVehicleType(startVehicle, look.paper, K.tunings.vehicles[startVehicle]);
    // A link or a saved game can name a place inside a wall.
    const size = K.tunings.vehicles[startVehicle];
    const at = vehicleSpots().named(startVehicle, { x: start.x, z: start.z, yaw: yawTowards(start, lookAt) });
    const v = new K.Vehicle(scene, startVehicle, size, new THREE.Vector3(at.x, groundY(at.x, at.z), at.z), at.yaw, look.paper);
    vehicles.push(v);
    startCar = v;
    await embody(v);
    startCarPose = v.pose0();
    enter(v);
  }

  // The Drive interface: the mode bar, the picker, the activity HUD, the paper people, the activities themselves. It comes with
  // the vehicles' chunk; G, B and T are kept until it is there.
  let drive: DriveUi | undefined;
  let activityMarkers: Markers | undefined;
  let activityMarkerKey = '';
  const installDriveUi = (): void => {
    const K = driveKit!;
    activityMarkers = new K.Markers(scene);
    drive = new K.DriveUi({
    parent: document.getElementById('paper-ui')!, scene, paper: look.paper, graph, groundY: terrainY, seed: 1, modeBar,
    tiles: () => navTiles(),
    host: {
      async startDriving(type, at) {
        // The rigid-body physics starts loading now, alongside the tiles and the hand-off below: the ground round the start first.
        const near = at ?? (director.mode === 'explore' ? director.view : focusPoint());
        physics.setFocus(near.x, near.z);
        physics.preload();
        // From the free camera the hero is set down first; the vehicle then starts from that spot. The camera's move in behind him
        // goes on while the vehicle is made: the player has the wheel before the camera has landed.
        await ensureWalk(false);
        // From a boat or the air first: back on the ground (a boat with no bank in reach is left where it is).
        if (sailing) endSail(true);
        if (flight) endFlight();
        // A pin on the map can be far from the streamed tiles: load them first, then find the road.
        const to = at ?? { x: focusPoint().x, z: focusPoint().z };
        if (at) { await streamer.update(new THREE.Vector3(at.x, 0, at.z), true); graph.sync(navTiles()); }
        let spot = vehicleSpots().near(type, to) ?? { x: to.x, z: to.z, yaw: driving ? driving.yaw : player.heading };
        // Already in this vehicle and no new start: carry on from where the car stands.
        if (driving && driving.type === type && !at) return { x: driving.group.position.x, z: driving.group.position.z };
        await K.prepareVehicleType(type, look.paper, K.tunings.vehicles[type]); // its cards, printed in the print worker
        // The physics world is up (and holds the ground and the walls round the spot) before a vehicle is stood in it.
        physics.setFocus(spot.x, spot.z);
        await physics.ready();
        if (driving) {
          // The vehicle being left is put away, not parked where the new one starts (they would overlap).
          const old = driving;
          exit(old);
          old.dispose();
          vehicles.splice(vehicles.indexOf(old), 1);
          if (old === startCar) startCar = null;
        }
        spot = vehicleSpots().near(type, to) ?? spot; // a landmark that arrived during the waits can have closed it
        const v = new K.Vehicle(scene, type, K.tunings.vehicles[type], new THREE.Vector3(spot.x, groundY(spot.x, spot.z), spot.z), spot.yaw, look.paper);
        vehicles.push(v);
        v.attach(physics);
        v.controls({ throttle: 0, steer: 0, handbrake: false }, STEP);
        physics.step(STEP);
        player.teleport(spot.x, groundY(spot.x, spot.z) + CAPSULE_LIFT_M, spot.z);
        v.syncVisual(STEP);
        enter(v);
        follow.snap();
        return { x: spot.x, z: spot.z };
      },
      walk() { if (director.mode === 'explore') void toWalk(); else leaveAll(false); },
      releasePointer() { input.releasePointer(); },
      ride(a) { void doAction(a); },
      position: () => focusPoint(),
      preload: () => { const p = focusPoint(); physics.setFocus(p.x, p.z); physics.preload(); },
    },
    });
    for (const [k] of DRIVE_KEYS) input.carry.delete(k);
    expose({ drive });
    modeBar.replay(); // a tab pressed before the vehicles' code was in
  };
  if (lean) for (const [k] of DRIVE_KEYS) input.carry.add(k);
  if (driveKit) installDriveUi();
  // The gamepad and the two-thumb touch controls: their code comes with the interface's late chunk. They write the state the keys and
  // the mouse write, at the start of the frame (`Input.poll`), so nothing of them waits a frame.
  const controlsMoment: ControlsContext = { mode: 'explore', canEnter: false };
  /** The prompt for the action in reach (comes with the controls' code). */
  let promptTag: import('./ui/actionPrompt.ts').ActionPromptTag | undefined;
  /** The first-run step on show (comes with the controls' code); not in scripted test runs. */
  let stepTag: import('./ui/firstSteps.ts').FirstStepTag | undefined;
  /** The moment the controls are in: the map camera, on foot (beside a vehicle or not) or a ride. */
  const readControlsMoment = (): ControlsContext => {
    controlsMoment.mode = director.mode === 'explore' ? 'explore' : (debug.mode as Mode);
    controlsMoment.canEnter = controlsMoment.mode === 'walk' && nearestWithin(player.position, vehicles, ENTER_RADIUS_M) !== undefined;
    controlsMoment.speed = driving?.speedMs; controlsMoment.ride = driving; controlsMoment.paid = drive?.system.paid; // what haptics feels
    controlsMoment.vy = driving?.vy ?? player.velY;
    return controlsMoment;
  };
  const installControls = async (): Promise<void> => {
    const kit = await loadUi();
    kit.installControls(input, readControlsMoment);
    menus.touchMoves = kit.touchMoves;
    promptTag = new kit.ActionPromptTag(document.getElementById('hud')!);
    // near the top centre (ui/paperUi.css), clear of the walker and the thumbs
    stepTag = new kit.FirstStepTag(document.getElementById('hud')!, config.test ? undefined : firstStep, (next) => {
      firstStep = next;
      controlsSeen ||= next === undefined;
      rememberFirstStep(storage, snapshot, next);
    }, resume.stepTime);
  };
  if (!lean) await installControls(); else defer('controls', 2, installControls);
  // Sail and Fly: before the first frame for a ride a link asks for, else just after it.
  if (ridesNow) await ensureRides(); else defer('rides', 4, ensureRides);
  /** Where the vehicles' chunk comes in (see `installDrive`) needs the street's paper: the people's and the vehicles' cards, printed in the print worker while the street fills (the vehicles' after the buildings'). */
  const idle = () => new Promise<void>((r) => { if ('requestIdleCallback' in window) requestIdleCallback(() => r(), { timeout: 1500 }); else setTimeout(r, 250); });
  /** The pace of the work that is not in the way of a frame: an idle moment, or, behind the loading screen (no frame matters there), the next task. */
  const pace = boot ? nextTask : idle;
  /** A player's cards of every other vehicle: once the world is up, one vehicle per idle moment. */
  let prewarmed = false;
  const prewarmRest = (): void => {
    if (prewarmed || !config.traffic || !driveKit) return;
    prewarmed = true;
    const K = driveKit;
    void handedOff.then(() => K.prewarmVehicles(look.paper, K.tunings.vehicles, undefined, idle)).catch((e: unknown) => console.warn('vehicles:', e));
  };
  let buildingsWarm: Promise<unknown> = Promise.resolve();
  let streetPaper: Promise<void> | undefined;
  const prepareStreetPaper = (): Promise<void> => (streetPaper ??= startWait((async (): Promise<void> => {
    const K = driveKit!;
    const kit = await loadHeroKit();
    for (const k of K.FIGURE_KINDS) void startWait(kit.preparePuppet(k, look.paper), `puppet-${k}`);
    if (!boot) await buildingsWarm; // behind the loading screen the buildings' prints are already ahead in the workers' queue: the vehicles' ask follows at once
    // the loading screen waits for the cards of the vehicles the traffic and the parked vehicles near the start asked for, not for every vehicle's
    if (config.traffic) { await K.vehiclesPreparing(look.paper); prewarmRest(); }
  })(), 'street-paper'));
  /** Reload from the notice of a failed download: the place is saved first, and a walker comes back on foot. */
  const reload = (): void => {
    writeSave(storage, snapshot());
    history.replaceState(null, '', reloadUrl(location.href, director.mode === 'walk'));
    location.reload();
  };
  // Any other part that fails in play: said once (the driving code's own notice takes its place).
  onLost = () => void handedOff.then(() => {
    const ui = document.getElementById('paper-ui')!;
    if (!ui.querySelector('.load-failed')) showLoadFailed(ui, 'load.failed', reload);
  });
  if (lost) onLost(); // what failed before this line
  /** The driving code did not download: its tabs and keys ask for it again, and the player is told. */
  let driveFailed = false;
  let clearDriveFailed: (() => void) | undefined;
  const installDrive = once(async (): Promise<void> => {
    try { driveKit ??= await loadDrive(); } catch (e) {
      driveFailed = true;
      void handedOff.then(() => { // behind the loading screen nobody would see it
        if (!drive) clearDriveFailed = showLoadFailed(document.getElementById('paper-ui')!, 'drive.failed', reload);
      });
      throw e;
    }
    walker.recheck(); // set down before this code was in, he was judged by the outlines only
    clearDriveFailed?.();
    makeTraffic(); makePeds();
    installDriveUi();
    traffic?.update(0, focusPoint());
    void park(true);
    void prepareStreetPaper();
  });
  modeBar.onWaiting = (m) => {
    if (!driveFailed) return;
    // Walk needs none of the driving code, so its tab works without it.
    if (m !== 'walk') void installDrive().catch((e: unknown) => console.warn('drive:', e));
    else if (director.mode === 'explore') void toWalk();
  };
  if (!driveKit) defer('drive', 3, installDrive);
  // The audio device opens once the first frame is out (its code is a late part, the last of them: nothing of it shows), not on the first key press in the middle of a walk.
  if (lean) defer('audio', 7, () => (boot ? audio.warm() : audio.prepare()).catch(() => undefined)); // behind the loading screen the score's pitches and the horn are made too
  /** After the first frame: every late part's code is asked for at once (the network works in parallel), and every part is set up on its own,
   * in a task of its own (so no two of them parse in one frame), none behind another's wait: each is marked (`ktm:late:<part>`) when it is in.
   * A part that fails is logged and the rest go on. */
  /** The late parts' code is asked for first, in the order the parts matter (the controls before what does not show), and the tiles the first frame
   * was holding back wait for it (see `TILES_WAIT_MS`): the connections the browser has are taken in the order the requests are made, and a part's
   * chunk behind a ring of tile files is a part that arrives seconds late. */
  const prefetchLate = (): Promise<unknown>[] =>
    [loadUi, loadDrive, loadRides, loadSky, loadAir, () => import('./audio/Audio.ts'), loadStreet].map((load) => load().catch(() => undefined));
  /** How long the tile ring waits for the late parts' code at most, ms. */
  const TILES_WAIT_MS = 800;
  const runLater = (): Promise<void> => {
    const parts = [...later].sort((a, b) => a.prio - b.prio);
    later.length = 0;
    const run = async (part: (typeof parts)[number]): Promise<void> => {
      await nextTask();
      try { await part.run(); performance.mark(`ktm:late:${part.name}`); } catch (e) { console.warn(`late part ${part.name} failed:`, e); trap?.note('late', e, part.name); }
    };
    // what shows comes first, all of it at once; what is heavy on this thread and nothing the player looks for (the creatures' cards, the hero's model) after it
    const firstDone = Promise.all(parts.filter((p) => p.prio < HEAVY_PRIO).map(run));
    // the heavy ones one at a time, in order: the people, then the creatures (the hero's model is asked for with the first group: the print worker takes its jobs in the order they come)
    const heavy = async (): Promise<void> => { for (const part of parts.filter((p) => p.prio >= HEAVY_PRIO)) await run(part); };
    return firstDone.then(heavy).then(async () => {
      void audio.prime().catch(() => undefined); // the sound device opens once every part is in (its code came with them): not on the first key press in the middle of a walk
      // the last of the late parts: the schema's code (a tenth of the game's) loads for a check of the file the first frame already read; behind the loading screen it is done at once
      if (boot) await verifyManifest(manifest); else { await idleGap(); void verifyManifest(manifest); }
    });
  };
  const zero = { throttle: 0, steer: 0, handbrake: false };
  for (const v of vehicles) v.controls(zero, STEP);
  physics.step(STEP); // registers the new colliders with scene queries
  player.teleport(start.x, groundY(start.x, start.z) + CAPSULE_LIFT_M, start.z);
  isPlaced = true;
  for (const v of vehicles) v.syncVisual(STEP);
  debug.vehicles = vehicles.length;
  debug.driving = startVehicle ?? null;
  if (!lean) await heroes.update(streamer.loaded());
  debug.trafficCount = traffic?.count ?? 0;
  debug.pedCount = peds?.count ?? 0;
  // Explore opens with no one standing in the world: the hero waits, hidden and off the physics, until Walk drops him.
  if (exploreStart) { player.setActive(false); player.mesh.visible = false; input.lockEnabled = false; exploreInput.enabled = true; }
  // The start, for restart(): where the player stood, faced and what time it was.
  const startPos = player.position.clone();
  const startHeading = player.heading;
  const startYaw = follow.yaw;
  const startTime = clock.time;
  const focusPoint = () => (driving ? driving.group.position : ridePos() ?? player.position);
  const lensFocus = new THREE.Vector3();
  const viewTarget = new THREE.Vector3();
  /** The ground point the free camera looks at (its look-at point), world axes. */
  const exploreTarget = () => viewTarget.set(director.view.x, director.ty, director.view.z);
  /** The light and the shadow box for the camera as it is now: the key is world-fixed, the fill and the box follow the view. */
  const applyLight = () => {
    if (director.drives) look.follow(yawOfHeading(director.view.heading), exploreTarget(), director.dist);
    else look.follow(follow.yaw, follow.look, 0);
  };
  window.__ktm = { impacts, prints, life, follow, director, farField: farField.field ?? farField, cameraUi, lookAt, physics, walk, streamer, heroes, player, scene, camera, clock, look, vehicles, graph, traffic, audio, streetLights, peds, missions, markers, minimap, mapScreen, route, waypoint, missionMarkers, hud, menus, weather, weatherPaper: street?.weatherPaper, strings: street?.strings, sky, skyBackdrop, air, drive, explore: { get ui() { return exploreUi; }, get tour() { return tour; }, get tracker() { return tracker; }, get stops() { return stops; }, capturePhoto: () => exploreFns!.capturePhoto(), linkNow: () => exploreFns!.linkNow(), get places() { return places; }, get photoOn() { return photoOn; } } };
  const noGestures = (): Gestures => ({ turnDeg: 0, tiltDeg: 0, zoom: [] });
  if (exploreStart) { director.setView(exploreStart); director.update(0, input, noGestures()); } else { director.setMode('walk'); }
  const initialHash = hashView ? location.hash : '';
  if (initialHash) director.noteHash(formatHash(director.view));
  streetLights.update(1, start, look.lamp); // lamps placed before the first render, so the lit programs compile in the warm-up
  look.materials.sweep(scene);
  // Warm-up: render until the frame time settles (program compiles happen in the first frames) before reporting
  // ready, so the first driven frames are not one long stall.
  if (!exploreStart) { follow.update(0, focusPoint(), input, lookAt, yawTowards(start, lookAt)); director.syncWalkLens(); }
  applyLight();
  look.setLens(director.sharp, director.dist);
  let prevFrame = performance.now();
  performance.mark('ktm:warm');
  for (let i = 0; i < 12; i++) {
    look.render(0, exploreStart ? exploreTarget() : lensFocus.copy(follow.look).setY(follow.look.y + 0.8));
    await new Promise((r) => requestAnimationFrame(r));
    const now = performance.now(); const took = now - prevFrame; prevFrame = now;
    if (i >= 2 && took < WARM_FRAME_MS) break;
  }
  if (debugMission.mission) missions?.accept(debugMission.mission.id);
  // `?activity=`: start it at ready, in `?vehicle=` or the vehicle the activity prefers.
  const startActivity = async () => {
    if (!config.activity) return;
    const info = ACTIVITIES.find((a) => a.id === config.activity)!;
    await drive!.startActivity({ vehicle: driving?.type ?? config.vehicle ?? info.preferred ?? 'taxi', activity: info.id });
  };
  await startActivity();
  await air?.ready.catch((e: unknown) => console.warn('[air] fixture:', e));
  if (config.ride) await doAction(config.ride);
  // Automated runs (the capture hook, tests) record the sound from their first step, so they get the engine before they start.
  if (navigator.webdriver || document.body.classList.contains('capture')) await audio.prepare();
  performance.mark('ktm:ready');
  window.__ktmReady = true;
  // The rest of the start's code (the parts that load after the first frame) is asked for now, all at once and ahead of the dynamic imports that need it: before the first frame it would share a slow line with the first frame's own bytes.
  for (const href of (document.querySelector('meta[name="ktm-start-chunks"]')?.getAttribute('content') ?? '').split(' ').filter(Boolean)) {
    const l = document.createElement('link'); l.rel = 'modulepreload'; l.href = href; l.crossOrigin = ''; l.dataset.start = ''; document.head.append(l);
  }
  if (uploads) uploads.eager = loading;
  warmer.eager = loading; // behind the loading screen no frame is running to spare the reads from: they are made at once, until the hand-off
  prints.enabled = printsInWorker;
  if (!boot) handOff(); // no loading screen: the world is up with the first frame
  // A player's ring of tiles is let go once the late parts' code has arrived (or after a moment): the code first, so every part is in within a second.
  if (lean) {
    void Promise.race([Promise.all(prefetchLate()), new Promise((r) => setTimeout(r, TILES_WAIT_MS))]).then(() => {
      performance.mark('ktm:tiles-released');
      releaseTiles();
      // what else asks the network for something goes with the tiles, after the parts' code: the hero's chunk, the people's cards
      heroes.prefetch();
      // the overview waits until the loading screen is gone, so that its pictures do not hold the first tiles up (a start from far out asks for it at once)
      void handedOff.then(() => farField.load()).catch(() => undefined);
    });
  } else releaseTiles();
  streamer.previews = lean;
  if (parkLater) void park(driveKit !== undefined);
  let laterAll: Promise<void> = Promise.resolve();
  if (lean) {
    buildingsWarm = startWait(look.buildings.prewarm(pace, true), 'buildings');
    if (driveKit) void prepareStreetPaper();
    // The walker is hidden until the first Walk: its shaders are compiled now, in parallel by the driver, so that showing it
    // does not stop a frame while they link.
    const warmWalker = async (): Promise<void> => { await pace(); await linkBlur(); await ensureHero(); await compileInScene(player.mesh); };
    void startWait(buildingsWarm.then(warmWalker), 'walker');
    if (config.pigeons) void startWait(loadRides().then((R) => R.preparePigeon(look.paper)), 'pigeon');
    // The parts the first frame did not need arrive now, one per idle moment, the vehicles and the maps first (their keys wait for them).
    laterAll = runLater();
  }
  if (!missionsEarly) void startWait(loadMissions().then((rt) => { installMissions(rt); performance.mark('ktm:late:missions'); }), 'missions');
  if (!lean) void verifyManifest(manifest);

  // Autosave every few seconds and whenever the tab is hidden or shown again.
  const snapshot = (): SaveData => {
    const car: Vehicle | null = driving;
    const p = car ? car.group.position : sailing || flight ? lastFoot : player.position;
    return { version: 1, ...(keptPlace ?? { x: p.x, y: p.y, z: p.z, heading: car ? car.yaw : rideYaw() ?? player.heading, vehicle: car ? car.type : null }), timeOfDay: clock.time, savedAt: Date.now(), ...(controlsSeen ? { controlsSeen: true } : { ...(firstStep && firstStep !== 'move' ? { firstStep } : {}), ...(stepTag?.shownS ? { stepTime: Math.round(stepTag.shownS) } : {}) }), ...(clock.mode === 'play' ? { playing: true } : {}), ...(tracker ? (tracker.count > 0 ? { visited: tracker.list() } : {}) : resume.visited && resume.visited.length > 0 ? { visited: resume.visited } : {}) };
  };
  startAutosave({ storage, snapshot, target: document });

  let autodriveLeft = config.autodrive ? AUTODRIVE_S : 0;
  input.autodrive = autodriveLeft > 0;
  let acc = 0;
  let last = performance.now();
  /** Simulated seconds since start or the last restart() (the capture hook's clock). */
  let simTime = 0;
  /** false while the capture hook drives the fixed clock. */
  let auto = true;
  const focus = new THREE.Vector3();
  const camDir = new THREE.Vector3();
  let minimapAcc = MINIMAP_INTERVAL_S;
  let sweepAcc = 0;
  let syncAcc = 0.75;
  let propsWarm = false;

  /**
   * Advance the game by frameDt seconds: fixed physics steps (or exactly `forced` of them), then everything else.
   * `riseDt` is the paper's own clock where it differs from the world's: a held world (frameDt 0) still lets paper finish rising.
   */
  const tick = (frameDt: number, forced?: number, riseDt = frameDt, camDt = frameDt) => {
    latency.lapStart();
    // The pickers' keys (keyboard, pad, touch) press their tabs while the driving code is missing after a failed download.
    if (driveFailed && !drive) for (const [code, mode] of DRIVE_KEYS) if (input.wasPressed(code)) { input.consume(code); modeBar.button(mode).click(); }
    const dt = Math.min(frameDt, 0.05);
    const cdt = Math.min(camDt, 0.05); // the camera's own step: a held world stands still, the camera does not
    simTime += frameDt;
    // The nav graph follows the streamer; traffic and the maps read it.
    graph.sync(navTiles());
    // Explore has no one standing in the world: WASD pan, E and F are camera keys, and traffic only needs updating while the view is close.
    const exploring = director.mode === 'explore';
    const camFocus = exploreTarget();
    const nearView = !exploring || director.dist <= RING_NEAR_M;
    if (flight) skyNow = ridesKit!.makeSky(groundY, clock.time);
    let steps = 0;
    if (!config.freeze) {
      if (forced !== undefined) steps = forced;
      else ({ steps, acc } = config.autodrive
        ? fixedSteps(acc, frameDt, STEP, Math.ceil(AUTODRIVE_MAX_FRAME_S / STEP), AUTODRIVE_MAX_FRAME_S)
        : fixedSteps(acc, frameDt, STEP, MAX_STEPS));
      if (steps > 0 && input.interactPressed && !busy && !exploring) {
        if (driving) exit(driving, true);
        else if (sailing) endSail();
        else if (flight) endFlight();
        else { const v = nearestWithin(player.position, vehicles, ENTER_RADIUS_M); if (v) { if (v.hasBody) enter(v, true); else if (!entering) void enterWhenReady(v); } }
      }
      for (let i = 0; i < steps; i++) {
        if (autodriveLeft > 0) { autodriveLeft -= STEP; input.autodrive = autodriveLeft > 0; }
        const axes = input.driveAxes();
        // Every vehicle needs its controller updated each step; unoccupied ones ignore the input and hold the handbrake.
        for (const v of vehicles) v.controls(axes, STEP);
        if (!exploring && !busy && flight?.kind !== 'pigeon') player.update(STEP, input, camera); // while driving this only ticks the seated pose
        if (sailing && !loading) sailing.update(STEP, axes); // a ride waits at its launch until the player sees it
        if (flight && !loading) stepFlight(STEP, axes);
        physics.step(STEP);
        // a crash of the driven vehicle: a sudden loss of speed between two steps is one impact event (the sound, the camera and the haptics read it)
        const driven: Vehicle | null = driving;
        const hit = driven ? driven.impactAfterStep(STEP) : 0;
        if (hit > 0 && driven) impacts.emit({ strength: hit, x: driven.group.position.x, z: driven.group.position.z, t: simTime });
        if (driven?.hasBody && vehicleSpots().recover(STEP, driven, axes.handbrake ? 0 : axes.throttle)) follow.snap();
      }
      latency.lap('walker and physics steps');
      for (let i = vehicles.length - 1; i >= 0; i--) {
        const v = vehicles[i]!;
        v.syncVisual(dt);
        if (v.occupied) continue;
        // A parked vehicle whose tile streamed out has nothing under it: one with a body falls away and is dropped once it has; one without is dropped as the tile goes.
        const p = v.group.position;
        if (v.hasBody ? p.y < LOST_BELOW_Y : (streamer.lodAt(p.x, p.z) ?? 0) !== 0) { v.dispose(); vehicles.splice(i, 1); }
      }
      // The physics world, once it is up, gives the parked vehicles near the player a body (a driven one can hit them); a few a frame.
      if (physics.isReady && !exploring) {
        const rig: Vehicle | null = driving;
        const bodyFocus = rig ? rig.group.position : player.position;
        let given = 0;
        for (const v of vehicles) {
          if (v.hasBody || given >= 2 || Math.hypot(v.group.position.x - bodyFocus.x, v.group.position.z - bodyFocus.z) > PARKED_BODY_RADIUS_M) continue;
          v.attach(physics); given++;
        }
      }
      // Walking up to a vehicle starts loading the physics it will need.
      if (!physics.started && !exploring && !driving && !sailing && !flight && nearestWithin(player.position, vehicles, PRELOAD_RADIUS_M)) { physics.setFocus(player.position.x, player.position.z); physics.preload(); }
      if (traffic || peds) graph.sync(navTiles());
      const at: Vehicle | null = driving;
      const focusPos = travel ?? (exploring ? camFocus : at ? at.group.position : ridePos() ?? player.position);
      latency.lap('vehicles');
      if (traffic && nearView) {
        // Kinematic targets set here are reached by the colliders during the next frame's physics steps.
        traffic.update(steps * STEP, focusPos, [focusPos, ...(life?.obstacles() ?? [])]);
      }
      latency.lap('traffic');
      if (peds && nearView) {
        syncPedSpawns();
        // People wait for ambient traffic and for any drivable vehicle that is moving.
        const cars: PedCar[] = traffic ? traffic.sim.cars.map((c) => ({ x: c.x, z: c.z, yaw: c.yaw, length: c.length, width: c.width, v: c.v })) : [];
        for (const v of vehicles) {
          const sp = Math.abs(v.speedMs);
          if (sp < 0.5) continue;
          const p = v.group.position;
          cars.push({ x: p.x, z: p.z, yaw: v.speedMs >= 0 ? v.yaw : v.yaw + Math.PI, length: v.tuning.length, width: v.tuning.width, v: sp });
        }
        latency.lap('people: spawn points, cars');
        peds.update(steps * STEP, focusPos, cars);
      }
    } else if (peds) {
      // A frozen scene still hands the people their figures once the models have loaded.
      peds.update(0, player.position);
    }
    latency.lap('people');
    const car: Vehicle | null = driving;
    // The printed contour step under the player's feet (the physics surface stays smooth).
    // On a landmark walk surface (terrace lid, podium, plinth, stair) the feet go on that surface instead (eased in Character).
    if (car) player.footLiftTarget = 0;
    else {
      const px = player.position.x, pz = player.position.z, h = streamer.heightAt(px, pz);
      const step = streamer.stepOffsetAt(px, pz);
      player.footLiftTarget = h === undefined ? step : footLiftAt({ smooth: h - BASE_ELEVATION_M, step, surface: heroes.surfaceAt(px, pz) });
    }
    const rider = ridePos();
    if (car) focus.copy(car.group.position); else if (rider) focus.copy(rider); else focus.copy(player.position).setY(player.position.y + player.footLift);
    if (!rider && !car) lastFoot.copy(player.position);
    if (travel) focus.copy(travel);
    const headingNow = car ? car.yaw : rideYaw() ?? 0;
    // The camera: the director places it in Explore and during a hand-off; on foot, driving, sailing or flying the chase camera does.
    const gestures = exploreInput.drain();
    const menuOpen = (mapScreen?.isOpen ?? false) || (missions?.listOpen ?? false) || (exploreUi?.anyOpen ?? false);
    const inReach = car ? undefined : nearestWithin(player.position, vehicles, ENTER_RADIUS_M);
    const nearVehicle = inReach !== undefined;
    const placed = director.update(cdt, input, gestures, { eTurns: !car && !rider && !nearVehicle, menuOpen });
    // The prompt for the action in reach, in this frame: the same check as the interact key's, with the control of the device used last.
    debug.nearVehicle = nearVehicle;
    // none while the key would do nothing: paused, or a boat with no bank in reach (a few grid lookups a frame).
    const adrift = sailing !== null && !ridesKit!.findShore(water!, sailing.sim.x, sailing.sim.z, sailing.sim.yaw);
    promptTag?.show(busy || menuOpen || director.flying || clock.pausedByPlayer || adrift ? undefined : {
      mode: exploring ? 'explore' : car ? 'drive' : sailing ? 'sail' : flight ? 'fly' : 'walk', near: rider ? undefined : inReach?.type,
    }, input.lastDevice);
    if (!placed) {
      if (held) { follow.dist = held.dist; follow.update(cdt, held.at, input, lookAt, headingNow); }
      else follow.update(cdt, focus, input, lookAt, headingNow);
      director.syncWalkLens();
    }
    // The first-run step, from where this frame left the player and the camera; none while the world takes no input.
    stepTag?.show(busy || menuOpen || director.flying || clock.pausedByPlayer ? undefined : {
      mode: exploring ? 'explore' : car ? 'drive' : sailing ? 'sail' : flight ? 'fly' : 'walk',
      x: exploring ? director.view.x : player.position.x, z: exploring ? director.view.z : player.position.z,
      heading: director.view.heading, dist: director.view.dist, near: nearVehicle,
    }, input.lastDevice, frameDt);
    latency.lap('camera');
    // V walks from the map camera and returns to it; the hand-off is a move, never a cut.
    if (input.wasPressed('KeyV')) {
      input.consume('KeyV');
      if (!menuOpen && !busy) { if (director.mode === 'explore') void toWalk(); else toExplore(); }
    }
    // a button pressed in the middle of a hand-off waits for it to land, then goes
    if (queuedMode && !director.flying && !modeBusy) { const q = queuedMode; queuedMode = undefined; if (q === 'walk' && director.mode === 'explore') void toWalk(); else if (q === 'explore' && director.mode === 'walk') toExplore(); }
    const written = director.hashToWrite(performance.now());
    // the map camera's own actions: what waited for it, the tour, and Photo mode's lens limits
    if (pendingExplore) {
      if (director.mode === 'explore' && !director.handingOff && !modeBusy) { const p = pendingExplore; pendingExplore = undefined; p.run(); }
      else if ((pendingExplore.left -= cdt) <= 0) pendingExplore = undefined;
    }
    const tourNow = tour, ui = exploreUi, visits = tracker, kit = exploreKit;
    if (tourNow && ui && visits && kit) {
      if (tourNow.active && director.mode !== 'explore') tourNow.end();
      if (photoOn && director.mode !== 'explore') { photoOn = false; ui.setPhoto(false); }
      if (tourNow.active) {
        // the player took the camera: the tour holds where it is rather than dragging the view back
        const panKeys = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => input.isDown(k));
        if (!menuOpen && (gestures.dragStart || gestures.zoom.length > 0 || gestures.turnDeg !== 0 || gestures.tiltDeg !== 0 || gestures.dbl || panKeys)) tourNow.interrupt();
        for (const ev of tourNow.update(frameDt, { flying: director.flying, at: director.view, ready: (s) => streamer.loaded().has(s.tile as TileId) })) {
          if (ev.type === 'fly') director.flyTo(ev.view, ev.seconds);
          else if (ev.type === 'arrive' && visits.mark(ev.stop.slug)) onVisited(ev.stop);
        }
      }
      ui.setTour(tourNow.stop, tourNow.position, tourNow.length, tourNow.paused);
      if (photoOn && director.mode === 'explore' && !director.flying) {
        const pv = kit.photoView(director.view);
        if (!kit.sameView(pv, director.view)) { director.view = pv; director.apply(); }
      }
    }
    if (written) history.replaceState(null, '', written);
    // Everything that follows the camera (streaming, sound, tags, maps) follows the ground it looks at while the director places it.
    if (director.drives) focus.copy(exploreTarget());
    cameraUi.setHeading(director.drives ? director.view.heading : headingOfYaw(follow.yaw));
    latency.lap('tour and interface');
    if (input.pausePressed) clock.togglePause();
    clock.advance(frameDt);
    // Light over time: the spec's moods blended by the game clock (or held by ?mood=), the rig turned with the camera.
    // Kathmandu's real time follows the wall clock (not under the capture hook's fixed clock); the sun's day shifts the light's schedule.
    if (auto) clock.syncLive(Date.now());
    const wallNow = Date.now();
    if (weather.mode === 'live') weather.poll(wallNow);
    const wl = weather.look(wallNow);
    look.setWeather(wl);
    look.setTime(clock.time, config.mood, sunNow());
    WIND.scale.value = wl.windScale;
    WIND.time.value = simTime;
    street?.strings.setEnabled(config.tihar ?? isTihar(clock.date));
    street?.strings.update(simTime);
    street?.weatherPaper.setLook(wl);
    street?.weatherPaper.update(simTime, focus, (x, z) => { const y = groundY(x, z); return Number.isFinite(y) ? y : undefined; });
    updateGlow(); // lit panes (headlights, tail lamps, windows) follow the mood's glow
    applyLight();
    latency.lap('clock, light, weather');
    look.setLens(director.sharp, director.dist);
    if (street) {
      street.props.shade.tint = look.post.o.shadowTint; street.props.shade.light.copy(PAGE_LIGHT.value); // the pools under poles and lamps: the world's shadow colour, away from the key
      latency.lap('lens and lights');
      street.props.update(frameDt, focus);
      latency.lap('props');
      street.signage.update(frameDt, held ? held.at : focus);
      latency.lap('signs');
    }
    life?.update(frameDt, held ? held.at : focus, Math.min(1, look.lamp), focus);
    if (street && !propsWarm) propsWarm = street.props.prewarm(loading ? 12 : 3);
    latency.lap('street life');
    streetLights.update(frameDt, focus, look.lamp);
    syncAcc += frameDt;
    if (syncAcc >= 0.75) { syncAcc = 0; syncWater(); syncPerches(); }
    latency.lap('street lights, water');
    pigeons?.update(dt, focus, simTime);
    look.buildings.rise.advance(Math.min(riseDt, 0.25)); // the rise clock: buildings stand up and fold on the fixed timeline
    latency.lap('birds, rise clock');
    air?.update(frameDt, simTime, held ? held.at : focus); // aircraft, their tags and the airfield, on the same clock
    // Stepping out to a thinner ring level unloads at once. Stepping in loads more tiles, so it waits until the camera has stayed
    // in that band for RING_SETTLE_MS: a zoom that flies through the bands never builds the tiles of the ones it passes.
    latency.lap('air');
    const wantLv: 0 | 1 | 2 = modeBusy || director.mode === 'walk' || !director.drives ? 0 : ringLevel(director.dist, ringLv);
    const nowMs = performance.now();
    if (wantLv !== ringWant) { ringWant = wantLv; ringWantSince = nowMs; }
    if (ringWant > ringLv || nowMs - ringWantSince >= RING_SETTLE_MS || modeBusy || director.mode === 'walk') ringLv = ringWant;
    void streamer.update(focus, false, ringLv);
    farField.update(focus, director.drives ? director.dist : 0, streamer.loaded());
    streamer.tick();
    void heroes.update(streamer.loaded());
    // Anything that arrived from a model file since the last sweep goes on paper too.
    sweepAcc += frameDt;
    if (sweepAcc >= 0.5) { sweepAcc = 0; look.materials.sweep(scene); }
    latency.lap('streaming rings');
    const speed = car ? Math.abs(car.speedMs) : 0;
    debug.speed = speed; debug.speedKmh = msToKmh(speed); debug.driving = car ? car.type : null; debug.vehicles = vehicles.length;
    debug.mode = modeOf({ driving: car !== null, sailing: sailing !== null, flying: flight !== null });
    const fp = flight?.pose;
    debug.altitude = fp ? Math.round(fp.y - groundY(fp.x, fp.z)) : 0;
    const riderMs = sailing ? sailing.sim.speed : fp ? fp.speed : undefined;
    if (riderMs !== undefined) { debug.speed = riderMs; debug.speedKmh = msToKmh(riderMs); }
    if (flight?.kind === 'glider' && flight.sim.landed) {
      if (landedFor === 0) say('say.landed', { k: keymap.capOf('KeyE') });
      landedFor += frameDt;
      if (landedFor > 4) endFlight();
    }
    hud.setExtra(fp ? tr('hud.up', { n: Math.round(fp.y - groundY(fp.x, fp.z)) }) : '');
    debug.trafficCount = traffic?.count ?? 0;
    debug.pedCount = peds?.count ?? 0;
    debug.cameraMode = director.mode;
    if (input.mutePressed && !exploring) audio.toggleMute();
    latency.lap('debug, hero state');
    audio.syncTemples(streamer.loaded().values());
    const ti = tileIndexAt(focus.x, focus.z);
    const zone = inGrid(ti.i, ti.j) ? manifest.tiles[tileId(ti.i, ti.j)]?.zone : undefined;
    camera.getWorldDirection(camDir);
    audio.update({
      t: simTime, position: focus, yaw: Math.atan2(camDir.x, camDir.z), zone, driving: car !== null, speedMs: speed, temples: audio.temples, horn: input.hornPressed, night: nightAmount(clock.time, sunNow()),
      foot: { phase: player.puppet?.phase ?? 0, walking: player.isGrounded && (player.puppet?.gait ?? 0) > 0.35, onBuilt: heroes.surfaceAt(player.position.x, player.position.z) !== undefined },
    });
    debug.audio = audio.state; debug.temples = audio.temples.length;
    const source = weather.source(wallNow), atState = weather.state(wallNow);
    hud.setSky({ sun: sunNow(), tempC: source === 'offline' ? undefined : atState.tempC, live: clock.mode === 'live' });
    sky?.sync({
      clockMode: clock.mode, weatherMode: weather.mode, clearAir: weather.clearAir, tihar: street ? street.strings.isOn : (config.tihar ?? isTihar(clock.date)),
      status: source === 'offline' ? tr('sky.offline')
        : `${source === 'live' ? tr('weather.live') : weather.label(wallNow)} · ${Math.round(atState.tempC)}°C · PM2.5 ${Math.round(atState.pm25)} · AQI ${Math.round(atState.aqi)}`,
    });
    latency.lap('sound');
    hud.update(dt, focus, clock.time, clock.paused, car ? msToKmh(car.speedMs) : sailing ? msToKmh(sailing.sim.speed) : fp ? msToKmh(fp.speed) : undefined, traffic?.count);
    latency.lap('hud, sky card');
    if (input.mapPressed && mapScreen?.toggle(focus.x, focus.z)) input.releasePointer();
    const yaw = car ? car.yaw : rideYaw() ?? player.heading;
    const headingDeg = director.mode === 'explore' ? director.view.heading : headingFromDirection(Math.sin(yaw), Math.cos(yaw));
    const info = waypoint.update(focus.x, focus.z);
    // The route to the waypoint, else the mission's or the job's target (map/route.ts; it searches only when it must).
    const jobs = drive?.markers() ?? [];
    route?.follow(graph, focus, waypoint.target, missionMarkers, jobs, car !== null, wallNow);
    const g = info && (route?.guide(focus) ?? info);
    hud.setWaypoint(g && { distance: g.distance, relDeg: relativeBearing(g.bearing, headingFromDirection(camDir.x, camDir.z)) });
    minimapAcc += frameDt;
    if (minimapAcc >= MINIMAP_INTERVAL_S) {
      minimapAcc = 0;
      minimap?.draw({ x: focus.x, z: focus.z, headingDeg, graph, traffic: traffic?.sim.cars ?? [], markers: [...missionMarkers, ...jobs], waypoint: waypoint.target, route: route?.ahead(focus), tone: toneFor(clock.time, sunNow()) });
    }
    const mapOpen = mapScreen?.isOpen ?? false;
    if (mapScreen && mapOpen) mapScreen.draw({ x: focus.x, z: focus.z, headingDeg, graph, markers: [...missionMarkers, ...jobs], waypoint: waypoint.target, route: route?.ahead(focus), tone: toneFor(clock.time, sunNow()) });
    debug.mapOpen = mapOpen;
    document.body.classList.toggle('map-open', mapOpen);
    debug.waypoint = waypoint.target ?? null;
    // Missions tick once per frame on simulated time (zero while frozen); the clock window uses the game clock.
    if (input.journalPressed) missions?.toggleList();
    if (missions?.listOpen) {
      const d = input.digitPressed();
      if (d !== undefined) missions?.accept(d === 0 ? 9 : d - 1);
      if (input.abandonPressed) missions?.abandon();
    }
    // Missions follow the hero (or his vehicle), not the free camera: panning over a marker completes nothing.
    const actor = car ? car.group.position : player.position;
    if (atLink && director.mode === 'walk' && !sailing && !flight && Math.hypot(actor.x - start.x, actor.z - start.z) > LEFT_LINK_M) {
      atLink = false;
      history.replaceState(history.state, '', reloadUrl(location.href, true));
    }
    missions?.tick({ dt: steps * STEP, x: actor.x, z: actor.z, speed: car ? Math.abs(car.speedMs) : player.speed, photo: input.photoPressed && !exploring, timeOfDay: clock.time });
    markers?.update(dt, groundY);
    // Landmarks visited on foot (or in a vehicle): within 60 m of the anchor, or on its plinth. The map camera visits nothing by panning.
    if (tracker && exploreUi) {
      if (director.mode === 'walk' && !director.flying) for (const s of tracker.update(actor.x, actor.z, onPlinth)) onVisited(s);
      if (tracker.count !== shownVisits) { shownVisits = tracker.count; exploreUi.setProgress(new Set(tracker.list()), tracker.total); }
    }
    // Drive activities and the three pickers: G, B, V and the digits are read here; the vehicle's state goes in, the HUD, toasts and paper people come out.
    const pick = input.digitPressed();
    if (drive && activityMarkers) {
    drive.update(frameDt, car ? { dt: steps * STEP, x: car.group.position.x, z: car.group.position.z, speed: Math.abs(car.speedMs), yaw: car.yaw, timeOfDay: clock.time } : null,
      { picker: input.drivePickerPressed, sail: input.sailPickerPressed, fly: input.flyPickerPressed, busy, paused: clock.pausedByPlayer, digit: missions?.listOpen ? undefined : pick, mode: debug.mode as Mode });
    const pins = drive.markers();
    const pinKey = pins.length === 0 && activityMarkerKey === '[]' ? activityMarkerKey : JSON.stringify(pins);
    if (pinKey !== activityMarkerKey) { activityMarkerKey = pinKey; activityMarkers.set(pins); }
    activityMarkers.update(dt, groundY);
    debug.activity = drive.system.view().kind;
    }
    const m = missions?.active;
    const placeNow = placeIndex.resolve(focus.x, focus.z, zone);
    placeLatin = placeNow.latin;
    hud.setPlace(placeNow);
    hud.setMuted(audio.state.muted);
    // Pause, the mission list and the mission cards follow the game state; a pause menu needs the mouse back.
    if (clock.pausedByPlayer && input.pointerLocked) input.releasePointer();
    hud.setPaused(clock.pausedByPlayer);
    menus.sync({ paused: clock.pausedByPlayer, muted: audio.state.muted, clock: formatClock(clock.time), place: placeNow.latin, listOpen: missions?.listOpen ?? false, list: missions?.listView() ?? NO_LIST, mission: missions?.hudView(actor.x, actor.z, clock.time) });
    debug.mission = m ? { id: m.mission.id, status: m.status, step: m.stepIndex, markers: markers?.count ?? 0 } : null;
    latency.lap('map, minimap, missions, menus');
    input.endFrame(!config.freeze && steps === 0);
  };
  /** The lens focuses on the player's chest (or the held look-at point), or on the ground the free camera looks at. */
  const render = () => {
    PAGE_TIME.value = simTime; // the river's drift runs on the simulated clock
    if (director.drives) lensFocus.copy(exploreTarget());
    else if (held) lensFocus.copy(held.at); else lensFocus.copy(follow.look).setY(follow.look.y + 0.6);
    const exploring = director.mode === 'explore';
    skyBackdrop?.update({
      mode: exploring ? 'explore' : 'walk', tilt: director.drives ? director.view.tilt : follow.pitch, groundY: director.drives ? director.ty : follow.look.y,
      dist: director.drives ? director.dist : 0, camera, viewportW: innerWidth, viewportH: innerHeight, time: simTime,
    }, look.skyState(camera), weather.look(Date.now()));
    placeHeroes();
    toLight.copy(look.lights.key.position).sub(look.lights.key.target.position);
    cull.update(camera, toLight);
    air?.airfield.cullTo(cull.frustum);
    if (driveKit) {
      const eye = trafficEye();
      for (const v of vehicles) {
        if (!dynamicCull.has(v.group)) dynamicCull.add(v.group, driveKit.VEHICLE_REACH_M, driveKit.VEHICLE_HEIGHT_M);
        v.detail(eye, dynamicCull); // the parked ones as the traffic: one mesh small on screen, none at a few pixels, no shadow far off
      }
    }
    dynamicCull.update(cull.frustum, toLight);
    street?.props.cull(cull.frustum, toLight);
    crowdBatch?.sync(cull.frustum);
    look.render(simTime, lensFocus);
    latency.submits++;
    street?.roadNames.update(camera, lensFocus, innerWidth, innerHeight);
  };

  // ---- the capture hook (window.__papercraft): restart(); step(T) on a fixed clock -------------------------------
  const restart = () => {
    simTime = 0; acc = 0; held = null;
    autodriveLeft = config.autodrive ? AUTODRIVE_S : 0; input.autodrive = autodriveLeft > 0; // a scripted drive starts over too
    // a run that starts in a vehicle starts in it again: the driver sits back down once the world is reset
    const reseat = driving !== null && driving === startCar;
    leaveAll(true);
    player.teleport(startPos.x, startPos.y, startPos.z);
    player.heading = startHeading;
    follow.yaw = startYaw; follow.dist = DIORAMA_DIST_M; follow.pitch = PITCH_DEFAULT_DEG; follow.snap(); follow.resetShake();
    clock.setTime(startTime);
    input.steer = null;
    street?.props.restart(player.position);
    street?.signage.settle(player.position); // the capture frames wait for the print, not for the build budget
    street?.signage.restart(player.position);
    life?.restart(player.position);
    look.materials.sweep(scene);
    // every building lies flat again and the rise starts over from the clock's zero, nearest the start first
    look.buildings.rise.reset();
    street?.weatherPaper.rearm();
    street?.strings.rearm();
    air?.restart();
    audio.record = true; // the hook drives the fixed clock: the sound engine logs what it decides, for the offline mix
    audio.restart({ x: startPos.x, z: startPos.z, yaw: startHeading });
    streamer.rearm(startPos);
    if (reseat && startCar) { if (startCarPose) startCar.place(startCarPose); enter(startCar); }
    // the camera is back in the mode the page opened in
    if (exploreStart) { heroAway(); showMode('explore'); director.setView(exploreStart); }
    else { player.mesh.visible = true; player.setActive(driving === null); input.lockEnabled = true; showMode('walk'); director.setMode('walk'); follow.snap(); }
    // the activity starts over with the world: people, fares and heat as at the start
    drive?.system.stop();
    if (drive && config.activity && driving) drive.system.start(config.activity, { x: driving.group.position.x, z: driving.group.position.z });
  };
  const stepFixed = (sec: number, fps = 60) => {
    auto = false; audio.record = true;
    const n = Math.max(1, Math.round(sec * fps));
    for (let i = 0; i < n; i++) tick(sec / n, Math.round((sec / n) / STEP) || 1);
    look.materials.sweep(scene);
    render();
    return simTime;
  };
  const walkPath = (points: [number, number][]): WalkResult => {
    auto = false; audio.record = true;
    let reached = 0, stuck = false;
    for (const [x, z] of points) {
      let t = 0, best = Infinity, sinceBest = 0;
      for (;;) {
        const dx = x - player.position.x, dz = z - player.position.z, d = Math.hypot(dx, dz);
        if (d < 0.8) { reached++; break; }
        if (d < best - 0.05) { best = d; sinceBest = 0; } else sinceBest += STEP;
        if (t > 60 || sinceBest > 2.5) { stuck = true; break; }
        input.steer = { x: dx, z: dz };
        tick(STEP, 1); t += STEP;
      }
      if (stuck) break;
    }
    input.steer = null;
    for (let i = 0; i < 30; i++) tick(STEP, 1);
    render();
    const p = player.position;
    return { reached, of: points.length, stuck, blockedBy: stuck ? `stopped at ${p.x.toFixed(1)}, ${p.z.toFixed(1)}` : null, heroPos: [+p.x.toFixed(2), +p.y.toFixed(2), +p.z.toFixed(2)] };
  };
  const hook: PaperHook = {
    restart, step: stepFixed,
    resume() { last = performance.now(); auto = true; audio.record = false; },
    /** Walk toward (x, z) on the page like the keys do (null stops): capture.py's route= shots steer the hero with it. */
    steer(x: number | null, z?: number) { input.steer = x === null || (!x && !z) ? null : { x, z: z ?? 0 }; },
    /** The paper sounds and the score of the logged run, as base64 WAV stems (capture.py --audio). */
    renderAudio: (seconds: number, o?: { from?: number }) => audio.renderStems(seconds, o?.from ?? 0),
    // standing pieces: the buildings (one card fold each) plus the other meshes and prop instances; the merged tile meshes and the ground are not pieces
    cards: () => countCards(scene, camera, (o) => o.parent?.name === 'terrain' || /^Scene$|terrain|relief/i.test(o.name) || (o as THREE.Mesh).userData.paperBuildings === true) + look.buildings.cardsInFrame(camera),
    // the hero's card pairs that cut into each other; while he is a pigeon, the bird's (wings at the pose now)
    clips: () => (flight?.kind === 'pigeon' ? flight.rig.clips().map((c) => ({ ...c, at: 'pigeon' })) : heroKitNow && player.puppet ? heroKitNow.puppetClips(player.puppet) : []),
    walkPath,
    look(x: number, z: number, dist = walkStart ? DIORAMA_DIST_M : 300, y?: number) {
      if (director.mode === 'explore') {
        // the free camera: hold this ground point at this distance, the tilt and heading it has
        director.setView({ ...director.view, x, z, dist });
        tick(1 / 60, 0);
        return;
      }
      const h = y ?? (groundY(x, z) + 1.5);
      held = { at: new THREE.Vector3(x, h, z), dist };
      follow.snap();
      if (config.signs) street?.signage.settle(held.at, dist > 90); // a high frame waits for the tags' print
      tick(1 / 60, 0);
    },
    get heroPos() { return player.position; },
    get time() { return simTime; },
    ready: true,
    buildMs: Math.round(performance.now() - T0),
    pieces: 0,
    hasHero: true,
    frame: { w: innerWidth, h: innerHeight, fovY: camera.fov, aspect: camera.aspect },
    look_: look, scene, camera, post: look.post, clock,
    /** Page build stats of every loaded tile: mask ms, build ms, hill layers, road triangles, mask px. */
    pageStats: () => Object.fromEntries(loader.pageStats),
    /** Start a mode (the picker's own action): `await __papercraft.ride({ kind: 'sail', boat: 'dunga', launch: 'pashupati' })`. */
    ride: (a: Action) => doAction(a),
    /** The pigeon, perched on the nearest temple tier to a point (a review frame). */
    gliderAt: async (x: number, z: number, agl: number, yaw: number) => { busy = true; try { await ensureWalk(); await startGlider('', { x, z, agl, yaw }); } finally { busy = false; travel = null; } },
    /** The nearest seeded thermal to a point: its centre, radius and cloud base (a review frame flies into it). */
    thermalNear: (x: number, z: number) => ridesKit!.seededThermals(THERMAL_SEED, { x, z }, 1500).sort((a, b) => Math.hypot(a.x - x, a.z - z) - Math.hypot(b.x - x, b.z - z))[0],
    groundAt: (x: number, z: number) => groundY(x, z),
    sailNow: () => sailing && { x: sailing.sim.x, z: sailing.sim.z, yaw: sailing.sim.yaw },
    flightNow: () => flight && { kind: flight.kind, ...flight.pose, clouds: flight.kind === 'glider' ? flight.cloudCount : 0 },
    pigeonAt: async (x: number, z: number, facing?: number) => { await ensureWalk(); await toLaunch({ x, z }); travel = null; startPigeon({ x, z }, facing); },
    mode: () => ({ mode: debug.mode, water: water?.tileCount ?? 0, perches: perches?.count ?? 0, pigeons: pigeons?.count ?? 0 }),
    /** The perches within `r` m of a point, nearest first (a review frame picks one). */
    perchesNear: (x: number, z: number, r = 60) => perches?.near(x, z, r) ?? [],
    /** The printed words: boards, stops, tags (counts, atlas bytes, draw calls, CPU ms per frame) and the road names on the HUD now. */
    signage: () => { const { signage, roadNames } = street!; return { ...signage.stats(), roadNames: roadNames.shown(), roadNameMs: Math.round(roadNames.msAvg * 1000) / 1000, roads: roadNames.roadCount }; },
  };
  window.__papercraft = hook;
  // The real frame times of the live loop (ms between animation frames), for the frame-time table of a review.
  const frameMs: number[] = [];
  const cpuMs: { tick: number[]; render: number[] } = { tick: [], render: [] };
  Object.assign(window.__ktm as object, { frameMs, cpuMs, latency, toWalk, toExplore });
  addEventListener('hashchange', () => { director.applyHash(location.hash); });

  // Whether any camera input has moved the camera since the last check (Explore pan, turn, zoom, tilt, a glide's inertia, a
  // fly-to, Walk): a held screen keeps drawing exactly while this is true. It compares the pose the tick left, before the draw touches it.
  const cameraWatch = new CameraWatch(camera);
  const cameraMoved = () => cameraWatch.moved();
  const dyn = new DynamicResolution({ levels: quality.dynLevels, enabled: dynamicResolutionEnabled(location.search, document.body.classList.contains('capture')) && !navigator.webdriver });

  const frameLoop = (now: number) => {
    // A hidden tab draws nothing and keeps `last`, so the clock catches up (it keeps real time) when the tab returns.
    if (document.hidden) return;
    // Physics runs in fixed steps; the clock follows wall time so slow frames do not slow the day.
    const frameDt = Math.max(0, (now - last) / 1000);
    if (auto && frameDt > 0) { frameMs.push(frameDt * 1000); if (frameMs.length > 4000) frameMs.shift(); }
    last = now;
    if (!auto) return;
    // the devices with no events of their own (a gamepad, the touch stick) are read first: what they say lands in this frame
    input.poll?.();
    // The pause menu, the mission list and the map hold the world: nothing in it moves behind them, so after the paper
    // has settled nothing is drawn and only the interface ticks (at once on input, else a few times a second).
    // The camera is not part of the held world: a drag, a key, the wheel, a glide that is still coasting or a fly-to moves it,
    // and a moving camera keeps the screen drawing until it has come to rest.
    const worldHeld = clock.pausedByPlayer || (missions?.listOpen ?? false) || (mapScreen?.isOpen ?? false);
    if (!gate.shouldDraw(now, { hidden: false, held: worldHeld })) {
      if (!gate.uiDue(now)) return;
      const tiles = streamer.loaded().size;
      tick(0, undefined, 0, 0);
      if (streamer.loaded().size !== tiles || cameraMoved()) gate.poke(now); // a tile that finished loading stands up; a camera input moved the view
      return;
    }
    if (worldHeld) { tick(0, undefined, frameDt, frameDt); if (cameraMoved()) gate.poke(now, REDRAW_MS); render(); return; }
    const t0 = performance.now();
    // Dynamic resolution: a frame that runs long draws the next ones with fewer pixels; headroom gives them back.
    const dynScale = loading ? undefined : dyn.sample(frameDt * 1000, now); // the frames behind the loading screen are not the game's: they do not move the resolution
    if (dynScale !== undefined) look.setRenderScale(dynScale);
    tick(frameDt);
    const t1 = performance.now();
    // Behind the loading screen nobody sees a frame, and a draw is 100 to 400 ms of the thread the loading needs: the loop does not draw (the hand-off's own steps do, where a draw is wanted).
    if (!loading) render();
    const t2 = performance.now();
    cpuMs.tick.push(t1 - t0); cpuMs.render.push(t2 - t1);
    if (cpuMs.tick.length > 4000) { cpuMs.tick.shift(); cpuMs.render.shift(); }
  };
  // The main thread's time for each frame that draws: from the start of the animation callback to its end.
  // A frame that throws is logged and reported, and the next frame comes as usual: one broken part does not stop the picture.
  renderer.setAnimationLoop((now: number) => { const t = performance.now(); latency.callbackStart(); try { frameLoop(now); } catch (e) { trap?.note('error', e, 'frame'); setTimeout(() => { throw e; }); } latency.callbackEnd(); latency.frame.push(t, performance.now() - t); });

  // ---- the hand-off: the loading screen goes once the start is in --------------------------------------------------
  /**
   * Everything the first view and the first seconds need is in, built, linked and drawn once: the tiles of the first view at full detail, every
   * part of the game that loads after the first frame (and what those started), the heroes, the range and the sky, the props standing, every
   * shader program linked and every texture uploaded, the sound's pitches made. Then the screen fades (300 ms) and nothing in the first view
   * arrives, rises or loads after it. The rest of the tile ring starts only now.
   * A device too slow for that is not kept behind the screen: at `cardLimit` the waits for the paper end, and what is still printing arrives in play.
   */
  const settleAndHandOff = async (screen: BootScreen): Promise<void> => {
    const frames = (n: number): Promise<void> => new Promise<void>((r) => { let i = 0; const f = (): void => { if (++i >= n) r(); else requestAnimationFrame(f); }; requestAnimationFrame(f); });
    const upTo = <T>(p: Promise<T>, ms: number, what: string): Promise<T | void> => {
      let late: ReturnType<typeof setTimeout> | undefined; // cleared once `p` is in, so the warning is only for a part that did not come
      return Promise.race([p, new Promise<void>((r) => { late = setTimeout(() => { console.warn(`loading: ${what} not in after ${ms / 1000} s; going on`); r(); }, ms); })]).finally(() => clearTimeout(late));
    };
    // the tiles of the first view and the landmarks at the start: the card's limit never opens on a world without them
    const view = firstView(streamer.whenStartSet(), () => heroes.update(streamer.loaded()).then(() => heroes.soon()), upTo);
    // the code of the late parts is the same promises the tiles waited for: the card never opens without the controls
    const card = cardLimit(performance.getEntriesByName('ktm:ready', 'mark')[0]?.startTime ?? performance.now(), Promise.all([view.tiles, view.landmarks, ...(lean ? prefetchLate() : [])]));
    const paperUpTo = <T>(p: Promise<T>, ms: number, what: string): Promise<T | void> => Promise.race([upTo(p, ms, what), card.reached]);
    const LIMIT_MS = 60_000;
    const STEPS = 6;
    const stage = (n: number, name: string): void => { screen.progress.step(n, STEPS); screen.render(); performance.mark(`ktm:load:${name}`); };
    const lensAt = (): THREE.Vector3 => (director.drives ? lensFocus.copy(exploreTarget()) : lensFocus.copy(follow.look).setY(follow.look.y + 0.6));
    // The GPU's share of the start is done as the pieces arrive (the thread is idle while the print workers draw): textures uploaded in slices and programs linked
    // every so often, so that the last step, once everything is in, has little left to do.
    const gpuSeen = new Set<THREE.Texture>();
    const uploadTextures = (budgetMs: number): void => {
      const t0 = performance.now();
      const todo: THREE.Texture[] = [];
      const take = (v: unknown): void => { if (v instanceof THREE.Texture && !gpuSeen.has(v)) todo.push(v); };
      scene.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.Material | THREE.Material[] | undefined;
        for (const mat of Array.isArray(m) ? m : m ? [m] : []) {
          for (const v of Object.values(mat)) take(v);
          for (const u of Object.values((mat as THREE.ShaderMaterial).uniforms ?? {})) take((u as { value?: unknown }).value);
        }
      });
      for (const tex of todo) {
        if (gpuSeen.has(tex)) continue;
        if (performance.now() - t0 > budgetMs) return;
        gpuSeen.add(tex); renderer.initTexture(tex);
      }
    };
    let warming = true;
    const warmLoop = (async (): Promise<void> => {
      let linked = 0;
      while (warming) {
        await new Promise<void>((r) => setTimeout(r, WARM_EVERY_MS));
        if (!warming) break;
        uploadTextures(WARM_SLICE_MS);
        if (performance.now() - linked > WARM_LINK_EVERY_MS) { await compileInScene(scene).catch(() => undefined); linked = performance.now(); }
      }
    })();
    // 1 the tiles of the first view, at the detail the ring wants
    await view.tiles;
    stage(1, 'tiles');
    // 2 every part that loads after the first frame, and everything those started (the loop runs until they start nothing new)
    await paperUpTo(laterAll, LIMIT_MS, 'the late parts');
    for (let n = -1; n !== startWaits.length;) { n = startWaits.length; await paperUpTo(Promise.all(startWaits), LIMIT_MS, 'the paper'); }
    stage(2, 'parts');
    // 3 the paper heroes whose tile is in, the range and the sky
    await paperUpTo(Promise.resolve(skyBackdrop?.preload()), LIMIT_MS, 'the sky');
    await view.landmarks;
    stage(3, 'sky');
    // 4 the street: props laid out, baked and standing, the prints painted
    for (let i = 0; i < 1200 && !card.over() && street && !(propsWarm && street.props.idle); i++) await frames(1);
    stage(4, 'street');
    // 5 shaders linked, read once and textures uploaded, the sky's pass drawn once: nothing builds in the first seconds of play
    warming = false; await warmLoop;
    await upTo(compileInScene(scene), LIMIT_MS, 'the shaders');
    const sky = skyBackdrop?.backdrop;
    for (let i = 0; i < 2; i++) {
      if (sky) sky.active = true;
      look.render(simTime, lensAt());
      if (sky) sky.active = false;
      await frames(1);
    }
    uploadTextures(Infinity);
    stage(5, 'shaders');
    // 6 calm: no program built, no tile or object added, the street standing, for four frames in a row
    let key = '', calm = 0;
    for (let i = 0; i < 600 && calm < 4 && !card.over(); i++) {
      await frames(1);
      const now = `${renderer.info.programs?.length ?? 0}|${streamer.loaded().size}|${scene.children.length}|${street ? street.props.idle : true}|${look.buildings.rise.time.value > 0}`;
      calm = now === key ? calm + 1 : 0; key = now;
    }
    stage(6, 'calm');
    // the hand-off: what stood behind the screen stands in front of it
    loading = false; streamer.standing = false; if (street) street.props.standing = false;
    loader.priority = 'auto'; warmer.eager = false; if (uploads) uploads.eager = false; dyn.reset(); stagePace.task = false; behindTheScreen.on = false;
    window.__ktmStart = { tiles: startIds, at: performance.now() };
    performance.mark('ktm:handoff');
    await screen.handOff();
    performance.mark('ktm:loaded');
    window.__ktmLoaded = true;
    handOff();
    keepFetched(); // what this visit fetched before the cache's worker took charge is kept for the next one
    releaseRest(); // the rest of the ring streams in, as it does for a camera that moves
  };
  if (boot) {
    void settleAndHandOff(boot).catch(async (e: unknown) => {
      console.warn('loading:', e);
      loading = false; streamer.standing = false; if (street) street.props.standing = false; loader.priority = 'auto'; warmer.eager = false; if (uploads) uploads.eager = false; stagePace.task = false; behindTheScreen.on = false;
      await boot.handOff(); window.__ktmLoaded = true; handOff(); releaseRest();
    });
  }
}

main().catch((e: unknown) => {
  // A start that stopped for want of a part's code: the notice takes the loading screen's place.
  if (lost) {
    document.getElementById('boot')?.remove();
    showLoadFailed(document.getElementById('paper-ui')!, 'load.failed', () => location.reload(), true);
  }
  document.getElementById('hud')!.textContent = `error: ${e instanceof Error ? e.message : String(e)}`; // ui-text: debug (the tests read this line)
  throw e;
});
