/**
 * The parked vehicles are set out one time. The start asks for them and so does the arrival of the driving code, in either
 * order: a second set would stand inside the first, and a set asked for before the code is in has nothing to be made with.
 */

/**
 * `park(code)` sets the parked vehicles out, after `full()` when it returns a wait (the start tile is not in full yet).
 * With `code` false (the driving code is not loaded) it does nothing, and the call that comes with the code does it.
 * A set that fails is forgotten, so the next call tries again.
 */
export function parkedOnce(setOut: () => Promise<void>, full: () => Promise<unknown> | undefined): (code: boolean) => Promise<void> {
  let done: Promise<void> | undefined;
  return (code) => {
    if (!code) return Promise.resolve();
    return (done ??= (full()?.then(setOut) ?? setOut()).catch((e: unknown) => {
      done = undefined;
      throw e;
    }));
  };
}
