/**
 * The low-latency canvas hint. `desynchronized: true` lets the browser present the canvas without waiting for the page's
 * compositing step, which takes a frame of waiting out of the path from a drawn frame to the screen where the platform
 * supports it (it is only a hint: elsewhere the context is the same as before). three.js does not pass the attribute on, so
 * the canvas it draws to is made here, with `getContext` asked for it.
 */
export interface ContextHost { getContext(type: string, attrs?: Record<string, unknown>): unknown }

/** Make `canvas` hand `desynchronized` (and what the renderer asks for) to the context it creates. Returns the same canvas. */
export function withLowLatency<T extends ContextHost>(canvas: T, on: boolean): T {
  if (!on) return canvas;
  const make = canvas.getContext.bind(canvas) as ContextHost['getContext'];
  canvas.getContext = (type: string, attrs?: Record<string, unknown>) => make(type, type.startsWith('webgl') ? { ...attrs, desynchronized: true } : attrs);
  return canvas;
}

/** Whether the browser honoured the hint for this context (false where the platform has no low-latency path). */
export function honoured(gl: { getContextAttributes(): { desynchronized?: boolean } | null } | null | undefined): boolean {
  return gl?.getContextAttributes()?.desynchronized === true;
}

/** `?desync=0` turns the hint off; a capture or a test run (where the frames are compared pixel for pixel) does not use it. */
export function wantsLowLatency(search: string, automated: boolean): boolean {
  const v = new URLSearchParams(search).get('desync');
  if (v === '0') return false;
  if (v === '1') return true;
  return !automated;
}
