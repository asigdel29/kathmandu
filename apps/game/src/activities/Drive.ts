import type * as THREE from 'three';
import type { VehicleType } from '@ktm/schema';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import type { NavGraph } from '../traffic/NavGraph.ts';
import { ActivityHud } from '../ui/ActivityHud.ts';
import { DrivePicker } from '../ui/DrivePicker.ts';
import { ModeBar } from '../ui/ModeBar.ts';
import { VisibleClock } from '../ui/timing.ts';
import type { DriveChoice } from '../ui/pickerModel.ts';
import { Toaster } from '../ui/Toaster.ts';
import { ActivitySystem } from './ActivitySystem.ts';
import { ActivityWorld } from './ActivityWorld.ts';
import { ActivityData, type ActivityTile } from './data.ts';
import type { ActivityTick, MarkerTarget } from './types.ts';

/** What the Drive interface needs from the game: put the player in a vehicle, take them out again. */
export interface DriveHost {
  /** Puts a vehicle of the type on the road nearest to `at` (default: where the player is), the player in it; says where. */
  startDriving(type: VehicleType, at?: { x: number; z: number }): Promise<{ x: number; z: number } | undefined>;
  /** Back on foot. */
  walk(): void;
  /** Gives the mouse back to the interface (the pointer is locked while playing). */
  releasePointer(): void;
}

export interface DriveUiOptions {
  parent: HTMLElement;
  scene: THREE.Object3D;
  paper?: PaperTextures;
  graph: NavGraph;
  tiles: () => Iterable<ActivityTile>;
  groundY: (x: number, z: number) => number | undefined;
  host: DriveHost;
  seed?: number;
}

/** What the game hands the Drive interface each frame besides the driven vehicle's state. */
export interface DriveKeys {
  /** G was pressed. */
  picker: boolean;
  /** 1 or 2 was pressed (choices of the running activity), else undefined. */
  choice?: number;
}

/**
 * The Drive interface and its activities in one object, so the game wires it with a few lines: the mode bar (Walk / Drive /
 * Sail / Fly), the Drive picker, the activity HUD and toasts, the paper people the activities ask for, and the
 * ActivitySystem that runs the taxi fares, the momo delivery, the bus route and the ride share.
 */
export class DriveUi {
  readonly system: ActivitySystem;
  readonly world: ActivityWorld;
  readonly data = new ActivityData();
  readonly modeBar: ModeBar;
  readonly picker: DrivePicker;
  readonly hud: ActivityHud;
  readonly toaster: Toaster;
  private clock = new VisibleClock(() => performance.now(), () => document.hidden);
  private driving = false;

  constructor(private o: DriveUiOptions) {
    this.system = new ActivitySystem({ graph: o.graph, places: () => this.data.places(), routes: () => this.data.routes(), seed: o.seed });
    this.world = new ActivityWorld(o.scene, o.paper, o.groundY);
    this.toaster = new Toaster(o.parent);
    this.hud = new ActivityHud(o.parent, { onChoose: (n) => this.system.choose(n) });
    this.modeBar = new ModeBar(o.parent, { onWalk: () => this.walk(), onDrive: () => this.picker.open('pointer') });
    this.picker = new DrivePicker(o.parent, () => this.modeBar.driveButton, { onStart: (c) => { void this.startActivity(c); }, onOpenChange: (open) => { if (open) o.host.releasePointer(); } });
  }

  get activity() { return this.system.active; }

  /** A point on the full map was chosen with "Drive here": the picker opens with it as the start. */
  driveHere(p: { x: number; z: number }, label = 'the map pin'): void {
    this.picker.setStart({ x: p.x, z: p.z, label });
    this.picker.open('pointer');
  }

  /** Start driving a vehicle with an activity (the picker's "Start driving", or the `?activity=` debug flag). */
  async startActivity(choice: DriveChoice): Promise<void> {
    const spot = await this.o.host.startDriving(choice.vehicle, choice.start);
    this.picker.setStart(undefined);
    this.modeBar.setMode('drive');
    this.driving = true;
    if (spot) this.system.start(choice.activity, spot);
  }

  /** Puts the vehicle on the road nearest to a point without touching the running activity (review captures, the debug hook). */
  relocate(type: VehicleType, at: { x: number; z: number }): Promise<{ x: number; z: number } | undefined> {
    return this.o.host.startDriving(type, at);
  }

  walk(): void {
    this.system.stop();
    this.o.host.walk();
    this.modeBar.setMode('walk');
    this.driving = false;
  }

  /** Pins the running activity wants on the world and the maps. */
  markers(): MarkerTarget[] { return this.system.markers(); }

  /**
   * Once per frame. `t` is the driven vehicle's state, or null on foot. `frameDt` is simulated seconds (0 while frozen);
   * the interface's own timers read wall time and stand still on a hidden tab.
   */
  update(frameDt: number, t: ActivityTick | null, keys: DriveKeys): void {
    this.data.sync(this.o.tiles());
    this.toaster.tick(this.clock.delta());
    if (keys.picker) this.picker.toggle('key');
    if (keys.choice !== undefined && !this.picker.isOpen) { this.hud.closeVia = 'key'; this.system.choose(keys.choice); }
    if (t) {
      if (!this.driving) { this.driving = true; this.modeBar.setMode('drive'); }
      if (this.system.active) this.system.tick(t);
    } else if (this.driving) {
      // got out of the vehicle some other way (E): the activity ends with it
      this.driving = false; this.system.stop(); this.modeBar.setMode('walk');
    }
    for (const toast of this.system.takeToasts()) this.toaster.show(toast);
    this.hud.update(this.system.view());
    this.world.update(frameDt, this.system.actors());
  }
}
