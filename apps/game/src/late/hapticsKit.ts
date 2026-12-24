/**
 * Haptics as a late part of its own: `controlsKit` asks for it once a gamepad is connected or the pointer is coarse, the
 * devices that can pulse. It adds the switch to the pause menu and returns the once-a-frame reader.
 */
import { Haptics, HAPTICS_KEY, HapticSense, SETTLE_READS, type GamepadLike, type HapticMoment } from '../input/haptics.ts';
import { h, pressable } from '../ui/Cards.ts';

/** localStorage, or nothing where the browser denies it. */
const store = (): Storage | undefined => { try { return window.localStorage; } catch { return undefined; } };

/**
 * The haptics switch, as the last button of the pause menu (the menu is in the first frame's code; the switch comes with
 * this part, so it shows where haptics can play). Reduced motion turns haptics off whatever the switch says, and the button says so.
 */
function hapticsSwitch(calm: MediaQueryList): { readonly on: boolean } {
  const state = { on: true };
  try { state.on = store()?.getItem(HAPTICS_KEY) !== 'off'; } catch { /* storage denied: on */ }
  const menu = document.querySelector('[aria-label="Paused"] .menu');
  if (!menu) return state;
  const btn = h('button', { class: 'btn', type: 'button', 'data-haptics': '' });
  const label = (): void => {
    btn.textContent = calm.matches ? 'Haptics: off (reduced motion)' : state.on ? 'Haptics: on' : 'Haptics: off';
    btn.setAttribute('aria-pressed', String(state.on && !calm.matches));
    btn.disabled = calm.matches;
  };
  pressable(btn, () => {
    state.on = !state.on;
    try { store()?.setItem(HAPTICS_KEY, state.on ? 'on' : 'off'); } catch { /* storage denied: the switch holds for this visit */ }
    label();
  });
  calm.addEventListener('change', label);
  label();
  menu.append(btn);
  return state;
}

/**
 * Start haptics: `pad` is the connected pad, `coarse` the touch-screen query. Returns what the controls call once a frame
 * with the game's moment, the frame's length (s) and the time (ms).
 */
export function installHaptics(pad: () => GamepadLike | undefined, coarse: MediaQueryList): (m: HapticMoment, dt: number, now: number) => void {
  const calm = matchMedia('(prefers-reduced-motion: reduce)');
  const on = hapticsSwitch(calm);
  const haptics = new Haptics({ pad, nav: navigator, phone: () => coarse.matches, off: () => calm.matches || !on.on });
  const sense = new HapticSense(SETTLE_READS);
  return (m, dt, now) => { for (const e of sense.read(m, dt)) haptics.fire(e, now); };
}
