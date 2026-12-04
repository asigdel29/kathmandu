/**
 * The length of (x, z). `Math.hypot` boxes its result on the heap on every call, and the people and traffic simulations call it
 * millions of times a minute: at the sizes the game works in (metres, never near the float limits) the square root of the sum of
 * squares is the same number without the garbage.
 */
export const hyp = (x: number, z: number): number => Math.sqrt(x * x + z * z);
