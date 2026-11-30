import { describe, expect, it } from 'vitest';
import { modeLabel, needleRotation } from './CameraUi.ts';

describe('the camera cluster', () => {
  it('the compass needle turns the other way from the camera: north is -heading', () => {
    expect(needleRotation(0)).toBe(0);
    expect(needleRotation(90)).toBe(-90); // looking east, north is on the left
    expect(needleRotation(73.54)).toBe(-73.5);
    expect(needleRotation(-30)).toBe(30);
  });
  it('the mode button offers Walk in Explore and Exit in Walk, both on V', () => {
    expect(modeLabel('explore')).toMatchObject({ text: 'Walk', cap: 'V' });
    expect(modeLabel('walk')).toMatchObject({ text: 'Exit', cap: 'V' });
    expect(modeLabel('explore').aria).toContain('(V)');
  });
});
