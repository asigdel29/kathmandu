import type * as THREE from 'three';
import type { VehicleType } from '@ktm/schema';
import type { PaperTextures } from '../paper/lib/paperkit-3d.js';
import type { NavGraph } from '../traffic/NavGraph.ts';
import { ActivityHud } from '../ui/ActivityHud.ts';
import { DrivePicker } from '../ui/DrivePicker.ts';
import { ModeBar } from '../ui/ModeBar.ts';
import { ModePickers } from '../ui/ModePickers.ts';
import { VisibleClock } from '../ui/timing.ts';
import type { DriveChoice } from '../ui/pickerModel.ts';
import { Toaster } from '../ui/Toaster.ts';
import type { Action, XZ } from '../modes/pickers.ts';
import { ActivitySystem } from './ActivitySystem.ts';
import { ActivityWorld } from './ActivityWorld.ts';
import { ActivityData, type ActivityTile } from './data.ts';
import type { ActivityTick, MarkerTarget, Mode } from './types.ts';

/** What the Drive interface needs from the game: put the player in a vehicle, take them out again. */
export interface DriveHost {
  /** Puts a vehicle of the type on the road nearest to `at` (default: where the player is), the player in it; says where. */
  startDriving(type: VehicleType, at?: { x: number; z: number }): Promise<{ x: number; z: number } | undefined>;
  /** Back on foot (out of the vehicle, the boat or the air). */
  walk(): void;
  /** Gives the mouse back to the interface (the pointer is locked while playing). */
  releasePointer(): void;
  /** A Sail or Fly row was chosen: board the boat, take off. */
  ride(action: Action): void;
  /** Where the player is (the distances the Sail and Fly rows print). */
  position(): XZ;
  /** The Drive picker has opened: a vehicle is likely next, so anything it needs can start loading. */
  preload?(): void;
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
  /** The mode bar when the game made it already (it is in the first frame's interface): this takes it over. */
  modeBar?: ModeBar;
}

/** What the game hands the Drive interface each frame besides the driven vehicle's state. */
export interface DriveKeys {
  /** G was pressed: open or close the Drive picker. */
  picker: boolean;
  /** B and T: the Sail and Fly pickers. */
  sail?: boolean;
  fly?: boolean;
  /** A mode change is under way (the world streams in at the far end): the picker keys wait. */
  busy?: boolean;
  /** The player paused the game: the toasts keep their time. */
  paused?: boolean;
  /** The digit key 1-9 pressed this frame (0 and none are undefined): chooses a row of an open Sail or Fly picker, else answers a question card (1 or 2). */
  digit?: number;
  /** The mode the game is in, for the tab that shows it. */
  mode?: Mode;
}

/**
 * The Drive interface and its activities in one object, so the game wires it with a few lines: the mode bar (Walk / Drive /
 * Sail / Fly), the Drive picker, the Sail and Fly pickers, the activity HUD and toasts, the paper people the activities
 * ask for, and the ActivitySystem that runs the taxi fares, the momo delivery, the bus route and the ride share.
 */
export class DriveUi {
  readonly system: ActivitySystem;
  readonly world: ActivityWorld;
  readonly data = new ActivityData();
  readonly modeBar: ModeBar;
  readonly picker: DrivePicker;
  readonly pickers: ModePickers;
  readonly hud: ActivityHud;
  readonly toaster: Toaster;
  private clock = new VisibleClock(() => performance.now(), () => document.hidden);
  private driving = false;

  constructor(private o: DriveUiOptions) {
    this.system = new ActivitySystem({ graph: o.graph, places: () => this.data.places(), routes: () => this.data.routes(), seed: o.seed });
    this.world = new ActivityWorld(o.scene, o.paper, o.groundY);
    this.toaster = new Toaster(o.parent);
    this.hud = new ActivityHud(o.parent, { onChoose: (n) => this.system.choose(n) });
    const tabs = {
      onWalk: () => { this.closePickers('pointer'); this.walk(); },
      onDrive: () => { this.pickers.closeAll('pointer'); this.picker.open('pointer'); },
      onSail: () => { this.picker.close('pointer'); this.pickers.toggle('sail', 'pointer'); },
      onFly: () => { this.picker.close('pointer'); this.pickers.toggle('fly', 'pointer'); },
    };
    this.modeBar = o.modeBar ?? new ModeBar(o.parent);
    this.modeBar.bind(tabs);
    this.picker = new DrivePicker(o.parent, () => this.modeBar.driveButton, { onStart: (c) => { void this.startActivity(c); }, onOpenChange: (open) => { if (open) { o.host.releasePointer(); o.host.preload?.(); } } });
    this.pickers = new ModePickers(o.parent, {
      trigger: (m) => this.modeBar.button(m),
      position: () => o.host.position(),
      onAction: (a) => { this.system.stop(); this.driving = false; o.host.ride(a); },
      onOpenChange: (open) => { if (open) o.host.releasePointer(); },
    });
  }

  get activity() { return this.system.active; }

  private closePickers(via: 'key' | 'pointer'): void { this.picker.close(via); this.pickers.closeAll(via); }

  /** A point on the full map was chosen with "Drive here": the picker opens with it as the start. */
  driveHere(p: { x: number; z: number }, label = 'the map pin'): void {
    this.picker.setStart({ x: p.x, z: p.z, label });
    this.pickers.closeAll('pointer');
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
    const wall = this.clock.delta();
    this.toaster.tick(keys.paused ? 0 : wall);
    this.pickers.update(wall / 1000);
    if (!keys.busy) {
      if (keys.picker) { this.pickers.closeAll('key'); this.picker.toggle('key'); }
      if (keys.sail) { this.picker.close('key'); this.pickers.toggle('sail', 'key'); }
      if (keys.fly) { this.picker.close('key'); this.pickers.toggle('fly', 'key'); }
    }
    const digit = keys.digit;
    if (digit !== undefined && digit > 0 && this.pickers.open) this.pickers.choose(digit - 1);
    else if (digit !== undefined && (digit === 1 || digit === 2) && !this.picker.isOpen) { this.hud.closeVia = 'key'; this.system.choose(digit); }
    if (t) {
      if (!this.driving) { this.driving = true; this.modeBar.setMode('drive'); }
      if (this.system.active) this.system.tick(t);
    } else if (this.driving) {
      // got out of the vehicle some other way (E): the activity ends with it
      this.driving = false; this.system.stop(); this.modeBar.setMode('walk');
    }
    if (keys.mode) this.modeBar.setMode(keys.mode);
    for (const toast of this.system.takeToasts()) this.toaster.show(toast);
    this.hud.update(this.system.view());
    this.world.update(frameDt, this.system.actors());
  }
}
