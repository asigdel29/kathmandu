/** Live air traffic and the airfield they use as one chunk: loaded after the first frame; `main.ts` holds it as `air`. */
import airCss from '../air/air.css?inline';

// the stylesheet comes inside the chunk's own file: one request, and nothing waits on a second
document.head.append(Object.assign(document.createElement('style'), { textContent: airCss }));
export { AirTraffic } from '../air/AirTraffic.ts';
export { airfieldCentre } from '../air/tia.ts';
