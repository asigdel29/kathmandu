import type { VehicleType } from '@ktm/schema';
import { ACTIVITIES, VEHICLE_CHOICES, type ActivityId } from '../activities/types.ts';
import { lang, t, type Key } from './strings.late.ts';

export interface DriveStart { x: number; z: number; label?: string }
export interface DriveChoice { vehicle: VehicleType; activity: ActivityId; start?: DriveStart }

/**
 * What the Drive picker holds: a vehicle, an activity and where to start. Picking an activity brings its preferred vehicle
 * (a bus for the route, the delivery motorbike for momo, a taxi for fares) until the player has chosen a vehicle themselves.
 */
export class PickerModel {
  vehicle: VehicleType = 'taxi';
  activity: ActivityId = 'free';
  start?: DriveStart;
  private touched = false;

  pickActivity(id: ActivityId): void {
    this.activity = id;
    const preferred = ACTIVITIES.find((a) => a.id === id)?.preferred;
    if (!this.touched && preferred) this.vehicle = preferred;
  }

  pickVehicle(type: VehicleType): void {
    if (!VEHICLE_CHOICES.some((v) => v.type === type)) return;
    this.vehicle = type;
    this.touched = true;
  }

  setStart(start: DriveStart | undefined): void { this.start = start; }

  choice(): DriveChoice { return { vehicle: this.vehicle, activity: this.activity, ...(this.start ? { start: this.start } : {}) }; }

  /** Whether the vehicle is the one the activity prefers (the picker marks it). */
  suits(activity: ActivityId = this.activity, vehicle: VehicleType = this.vehicle): boolean {
    const preferred = ACTIVITIES.find((a) => a.id === activity)?.preferred;
    return !preferred || preferred === vehicle;
  }

  /** A short line when the vehicle is not the one the activity wants, else undefined. */
  hint(): string | undefined {
    const preferred = ACTIVITIES.find((a) => a.id === this.activity)?.preferred;
    if (!preferred || preferred === this.vehicle) return undefined;
    const name = t(`veh.${preferred}` as Key);
    return t('dp.suits', { activity: t(`act.${this.activity}`), vehicle: lang() === 'en' ? name.toLowerCase() : name });
  }
}
