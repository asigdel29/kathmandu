# Interface motion contract (HUD, menus, pickers, cards, toasts, map)

Source: the owner's interface-craft reference sheets (after Emil Kowalski's rules on interface motion). The paper
world moves by the laws in `docs/paper-spec.md`
(hinges, 8-15 % overshoot, settled by ~1 s). The INTERFACE does not: it is fast, quiet and physical. Where the two
meet, this contract wins for anything the player operates more than a few times a session.

## Rules (numbers are hard limits for review)

1. **Do not animate what repeats.** Mode switches (Walk / Drive / Sail / Fly), pause, map toggle, mute, HUD updates,
   camera zoom steps and every keyboard-initiated action: no open/close animation. Repeated UI appears in 0 ms.
2. **Easing.** Enter and exit: ease-out, `cubic-bezier(0.23, 1, 0.32, 1)`. Moves on screen: ease-in-out,
   `cubic-bezier(0.77, 0, 0.175, 1)`. Drawers: `cubic-bezier(0.32, 0.72, 0, 1)`. Never `ease-in`. Never the built-in
   `ease-out` alone (too weak). Hover and colour: `ease`. Constant motion (meters, progress): `linear`.
3. **Durations.** Buttons 100-160 ms; tooltips and small popovers 125-200 ms; dropdowns and pickers 150-250 ms;
   cards and drawers 200-300 ms (the only things allowed to reach 300). Nothing in the interface is longer than 300 ms
   except first-time narrative moments (a tour caption, "Fare paid", the controls card on first load), which may
   take the paper rise (<= 600 ms) once.
4. **Physics.** Enter from `scale(0.95)` + `opacity: 0`, never `scale(0)`. Pressables get `transform: scale(0.97)`
   on `:active` (100-160 ms). Popovers scale from their trigger (`transform-origin` at the trigger); modals stay
   centred. Crossfades that look like two objects get `filter: blur(2px)` during the swap (never more than 20 px).
5. **Tooltips.** Delay the first (400-600 ms), then adjacent tooltips open instantly with no animation while one is
   open.
6. **Gestures are interruptible.** CSS transitions or springs, never keyframes, for anything triggered rapidly
   (toasts, pickers, the map drawer). Drawers dismiss on a flick: velocity above 0.11 px/ms dismisses regardless
   of distance; damping, not a wall, past the natural boundary; pointer capture during drag; ignore extra touches.
7. **Never drop frames.** Animate only `transform` and `opacity`; no layout properties; never set CSS variables on a
   parent during a drag (set `transform` on the element). The world renders at 60 fps underneath; UI motion must
   not take a millisecond from it (measure with the perf HUD during a picker open).
8. **Edge cases, invisibly.** Hover styles only under `@media (hover: hover) and (pointer: fine)`; honour
   `prefers-reduced-motion` (keep opacity, remove movement); pause timers (momo heat bar, toasts, tour) when the tab
   is hidden; the game clock keeps real time.
9. **Great defaults.** One toast system mounted once, called from anywhere; one picker component; one card
   component; consistent spacing and type scale; stagger lists 30-80 ms per item and never block input on it.
10. **Review in slow motion.** Every UI PR attaches a 5x slow-motion capture (DevTools or a `?slowmo=5` flag that
    multiplies CSS durations) of each new transition, plus the duration and easing used, in a Before/After table.

## Paper and speed, reconciled

A paper tag or card can still read as paper at 180 ms: a 3-4 degree hinge tilt from its anchor with ease-out, cut
edge and shadow already present, no overshoot. Save the springy rise for the world and for first-time moments.
