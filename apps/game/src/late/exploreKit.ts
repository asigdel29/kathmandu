/**
 * The landmarks, the tour, search and Photo mode as one chunk: loaded after the first frame (a link that names a place
 * loads it first); `main.ts` holds it as `explore`.
 */
import exploreCss from '../ui/exploreUi.css?inline';

// the stylesheet comes inside the chunk's own file: one request, and nothing waits on a second
document.head.append(Object.assign(document.createElement('style'), { textContent: exploreCss }));
export { ExploreUi } from '../ui/ExploreUi.ts';
export { landmarkEntries, loadPlaces, PlaceSearch } from '../explore/search.ts';
export { parseLandmarks, tourOrder, tourStops, VisitTracker } from '../explore/landmarks.ts';
export { buildLinkUrl, placeView, presetFor, resolvePlace, walkSpawn } from '../explore/link.ts';
export { creditText, drawCreditStrip, hexRgba, PHOTO_H, PHOTO_W, photoFileName, photoView, sameView } from '../explore/photo.ts';
export { flySeconds, Tour } from '../explore/tour.ts';
export { LayingTag } from '../ui/LayingTag.ts';
