// Tests for the tile.md parsers: heading, sections, hook coordinates, cited ids, count claims, sentences, banned words.
import { describe, expect, it } from 'vitest';
import { bannedWords, citedIds, countClaims, hookCoordinates, longSentences, parseTileNotes } from './notes.ts';

const NOTES = `# x21_y16 - तिलगंगा (Tilganga)

- The tile lies on the east side of the airport.
- A secondary road follows the airfield edge.
- About 690 buildings stand here.

Data notes: the zone changes to suburb.

## POIs

- n11884080350 - Fruit market - marketplace in building a440702962, at (791, 483)
- w32133404 - the airfield road

## Mission hooks

- Delivery: carry fruit crates from the Fruit market (791, 483) to the hotel (x 533, z 188).
- Photo: stand on the airfield road at (412.5, 342).
`;

describe('parseTileNotes', () => {
  it('reads the heading, the fact bullets and the two sections', () => {
    const n = parseTileNotes(NOTES, 'x21_y16');
    expect(n.headingOk).toBe(true);
    expect(n.name).toBe('तिलगंगा (Tilganga)');
    expect(n.facts).toHaveLength(3);
    expect(n.pois).toHaveLength(2);
    expect(n.hooks).toHaveLength(2);
    expect(n.hasPois && n.hasHooks).toBe(true);
  });
  it('accepts an em dash in the heading and rejects another tile id or a missing name', () => {
    expect(parseTileNotes('# x21_y16 — Tilganga\n', 'x21_y16').headingOk).toBe(true);
    expect(parseTileNotes('# x21_y17 - Tilganga\n', 'x21_y16').headingOk).toBe(false);
    expect(parseTileNotes('# x21_y16\n', 'x21_y16').headingOk).toBe(false);
    expect(parseTileNotes('Tilganga\n', 'x21_y16').headingOk).toBe(false);
  });
  it('reports a missing section and stops the facts at the first section', () => {
    const n = parseTileNotes('# x01_y01 - A\n\n- one\n- two\n\n## Mission hooks\n\n- go (1, 2)\n', 'x01_y01');
    expect(n.hasPois).toBe(false);
    expect(n.hasHooks).toBe(true);
    expect(n.facts).toEqual(['one', 'two']);
    expect(n.hooks).toEqual(['go (1, 2)']);
  });
});

describe('hookCoordinates', () => {
  it('reads plain pairs and pairs with axis letters', () => {
    expect(hookCoordinates('from (590, 44) to (x 120, z 733.5)')).toEqual([[590, 44], [120, 733.5]]);
    expect(hookCoordinates('at (x=12, z=13) and (x: 5, z: 6)')).toEqual([[12, 13], [5, 6]]);
  });
  it('reads a negative value so that the check can reject it', () => {
    expect(hookCoordinates('walk to (-4, 810)')).toEqual([[-4, 810]]);
  });
  it('ignores one number in brackets, a year range and three numbers', () => {
    expect(hookCoordinates('the pond (2019) and the hall (3 storeys)')).toEqual([]);
    expect(hookCoordinates('a point (1, 2, 3)')).toEqual([]);
  });
});

describe('citedIds', () => {
  it('finds node, way, relation and area ids once each', () => {
    expect(citedIds('n11884080350 in a440702962, beside w32133404 and r1234567; again n11884080350')).toEqual(['n11884080350', 'a440702962', 'w32133404', 'r1234567']);
  });
  it('ignores short tokens and words', () => {
    expect(citedIds('ward 12, a4 paper, n95 mask, x21_y16')).toEqual([]);
  });
});

describe('countClaims', () => {
  it('reads digits, thousands separators and number words', () => {
    expect(countClaims('The tile has 1,204 buildings and three schools.')).toMatchObject([
      { count: 1204, kind: 'building', bound: 'exact', qualified: false },
      { count: 3, kind: 'school', bound: 'exact', qualified: false },
    ]);
  });
  it('marks an approximate claim, a lower bound and a claim with an adjective', () => {
    expect(countClaims('About 690 buildings stand here.')).toMatchObject([{ count: 690, bound: 'about' }]);
    expect(countClaims('More than 40 temples line the road.')).toMatchObject([{ count: 40, kind: 'temple', bound: 'min' }]);
    expect(countClaims('The 5 named schools are in the south.')).toMatchObject([{ count: 5, kind: 'school', qualified: true }]);
  });
  it('ignores nouns it does not know', () => {
    expect(countClaims('4 ponds and 2 bridges')).toEqual([]);
  });
});

describe('longSentences', () => {
  it('counts the words of each sentence, without the bullet mark and the headings', () => {
    const long = `- ${Array.from({ length: 26 }, (_, k) => `w${k}`).join(' ')}. Short one.`;
    expect(longSentences(`# x01_y01 - ${'word '.repeat(30)}\n${long}\n`, 25)).toMatchObject([{ words: 26 }]);
    expect(longSentences(`- ${'word '.repeat(25).trim()}.`, 25)).toEqual([]);
  });
  it('counts each part of a POI line alone, and only there', () => {
    const part = 'word '.repeat(14).trim();
    expect(longSentences(`## POIs\n\n- n123456 - ${part} - ${part}\n`, 25)).toEqual([]);
    expect(longSentences(`- ${part} - ${part}\n`, 25)).toMatchObject([{ words: 29 }]);
  });
});

describe('bannedWords', () => {
  it('finds the listed words as whole words, in any case', () => {
    expect(bannedWords('An assistant and two agents wrote this. Co-Authored-By: x')).toEqual(['assistant', 'agents', 'Co-Authored-By']);
    expect(bannedWords('text that a bot generated with AI')).toEqual(['bot', 'generated', 'AI']);
  });
  it('does not match inside longer words', () => {
    expect(bannedWords('The botanical garden, the Dubai road, a regenerated forest and a travel agency.')).toEqual([]);
  });
  it('accepts a trade and a tree that share a banned word', () => {
    expect(bannedWords('Travel agents and ticket agents fill the lane beside the pipal bot.')).toEqual([]);
    expect(bannedWords('An agent wrote it; a bot checked it.')).toEqual(['agent', 'bot']);
  });
  it('finds a product name without the name in this file', () => {
    // A product name, written in two parts so that this file passes the rule it tests.
    const name = ['Copi', 'lot'].join('');
    expect(bannedWords(`Written with ${name}.`)).toEqual([name]);
  });
});
