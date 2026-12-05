import { LoadProgress, partOf } from './progress.ts';

/** The loading screen in index.html: painted by the page's first bytes, driven from here once the game's code is in. */
export class BootScreen {
  readonly progress = new LoadProgress();
  private bytesOf = new Map<string, number>();
  private shown = -1;
  private gone = false;

  private constructor(private el: HTMLElement, private fill: HTMLElement, private note: HTMLElement) {}

  /** The screen, or undefined where the page has none (a test or a capture run, the QA pages). */
  static attach(): BootScreen | undefined {
    const el = document.getElementById('boot'), fill = document.getElementById('boot-fill'), note = document.getElementById('boot-note');
    if (!el || !fill || !note || document.documentElement.classList.contains('no-boot')) { el?.remove(); return undefined; }
    const s = new BootScreen(el, fill, note);
    s.watch();
    return s;
  }

  /** The files that have come in count toward their part, as the page's resource timing sees them (the game's code and the workers' too, which were asked for before this ran). */
  private watch(): void {
    const meta = document.querySelector('meta[name="ktm-start-js"]');
    this.progress.expect('js', Number(meta?.getAttribute('content')) || 0);
    const take = (list: PerformanceEntryList): void => {
      for (const e of list as PerformanceResourceTiming[]) {
        const key = partOf(e.name);
        if (!key) continue;
        const bytes = (this.bytesOf.get(key) ?? 0) + (e.encodedBodySize || e.transferSize || 0);
        this.bytesOf.set(key, bytes);
        this.progress.got(key, bytes);
      }
      this.render();
    };
    take(performance.getEntriesByType('resource'));
    try { new PerformanceObserver((l) => take(l.getEntries())).observe({ type: 'resource' }); } catch { /* no resource timing: the steps alone move the bar */ }
  }

  /** Draw the bar where the progress is now. */
  render(): void {
    if (this.gone) return;
    const f = this.progress.fraction;
    if (Math.abs(f - this.shown) < 0.004) return;
    this.shown = f;
    this.fill.style.transform = `scaleX(${f.toFixed(3)})`;
    this.el.setAttribute('aria-valuenow', String(Math.round(f * 100)));
  }

  say(text: string): void { this.note.textContent = text; }

  /** The bar is full; the screen fades in 300 ms (opacity only, ease-out) and leaves the page. Settles when it is gone. */
  handOff(): Promise<void> {
    if (this.gone) return Promise.resolve();
    this.gone = true;
    this.fill.style.transform = 'scaleX(1)';
    this.el.setAttribute('aria-valuenow', '100');
    return new Promise<void>((resolve) => {
      let done = false;
      const end = (): void => { if (done) return; done = true; this.el.remove(); resolve(); };
      this.el.addEventListener('transitionend', end, { once: true });
      setTimeout(end, 340);
      this.el.classList.add('gone');
    });
  }
}
