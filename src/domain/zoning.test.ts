import { describe, expect, it } from 'vitest';

import { formatGpuDate, zoneFamily, zoneShares } from './zoning.ts';

describe('famille de zone', () => {
  it.each([
    ['U', 'U'],
    ['AUc', 'AU'],
    ['AUs', 'AU'],
    ['A', 'A'],
    ['Ah', 'A'],
    ['Nh', 'N'],
    [' n ', 'N'],
    ['', null],
    [null, null],
    ['X', null],
  ])('%s → %s', (type, family) => expect(zoneFamily(type)).toBe(family));
});

describe('parts de zone', () => {
  it('additionne les morceaux d’une zone, trie par part et écarte les simples contacts', () => {
    expect(
      zoneShares(
        [
          { key: 'doc|N', areaM2: 100 },
          { key: 'doc|UA', areaM2: 500 },
          { key: 'doc|UA', areaM2: 397 },
          { key: 'doc|UB', areaM2: 3 },
        ],
        1000,
      ),
    ).toEqual([
      { key: 'doc|UA', areaM2: 897, share: 0.897 },
      { key: 'doc|N', areaM2: 100, share: 0.1 },
    ]);
  });
  it('ne dépasse jamais 100 % et ne divise pas par zéro', () => {
    expect(zoneShares([{ key: 'a', areaM2: 1200 }], 1000)[0]!.share).toBe(1);
    expect(zoneShares([{ key: 'a', areaM2: 1 }], 0)).toEqual([]);
  });
  it('départage deux parts égales par la clé', () => {
    expect(zoneShares([{ key: 'b', areaM2: 1 }, { key: 'a', areaM2: 1 }], 2).map((z) => z.key)).toEqual(['a', 'b']);
  });
});

describe('date du GPU', () => {
  it.each([
    ['20231219', '19/12/2023'],
    ['2023-12-19', '19/12/2023'],
    ['', null],
    [null, null],
  ])('%s → %s', (value, expected) => expect(formatGpuDate(value)).toBe(expected));
});
