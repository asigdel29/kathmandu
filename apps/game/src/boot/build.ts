/** Which deploy this page is. The name is in index.html only (build/bootHints.ts writes it there). */

/**
 * The build that the page names, empty in a development server, a test or a worker. It is read from the page and not written
 * into the code: a name in a chunk gives that chunk a new file name on every deploy, and a returning player loads it again.
 */
export const buildOf = (): string => (typeof document === 'undefined' ? '' : document.querySelector?.<HTMLMetaElement>('meta[name="ktm-build"]')?.content ?? '');
