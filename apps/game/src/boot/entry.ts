// The page's entry. It is small on purpose: the loading screen of index.html is already on its way to the glass, and the game's code (a megabyte of script
// that runs for a quarter of a second before it yields) must not run before that first paint. This waits for the frame that paints the screen, then
// imports the game; the game's code was fetched in parallel from the first bytes of the page (the modulepreload links).
// A test or a capture run has no loading screen and starts at once.
export {};
const painted = (): Promise<void> => new Promise<void>((resolve) => {
  const give = setTimeout(resolve, 150); // a hidden tab has no frames
  requestAnimationFrame(() => setTimeout(() => { clearTimeout(give); resolve(); }, 0));
});

if (!document.documentElement.classList.contains('no-boot')) await painted();
// The game's code did not download: index.html reloads the page one time, then says so.
try { await import('../main.ts'); } catch (e) { (window as { __ktmNoStart?: () => void }).__ktmNoStart?.(); throw e; }
