import { describe, expect, it } from 'vitest';

import { constructibilityWarnings } from './constructibility.ts';

const commune = (rnu: boolean, name: string | null = 'Beaumont') => ({ code: '37021', name, rnu: { status: 'ok' as const, data: rnu } });

describe('avertissements de constructibilité', () => {
  it('rien en zone urbaine ou à urbaniser, ni sans famille connue', () => {
    const zones = [{ label: 'UA', family: 'U' as const }, { label: '1AU', family: 'AU' as const }, { label: '?', family: null }];
    expect(constructibilityWarnings(zones, [commune(false), { code: '1', name: null, rnu: { status: 'unavailable' } }])).toEqual([]);
  });

  it('nomme les zones agricoles et naturelles', () => {
    const warnings = constructibilityWarnings([{ label: 'A', family: 'A' }, { label: 'Nh', family: 'N' }], []);
    expect(warnings).toHaveLength(2);
    expect(warnings[0]).toContain('Zone A agricole');
    expect(warnings[1]).toContain('Zone Nh naturelle');
  });

  it('signale le règlement national d’urbanisme, avec le code faute de nom', () => {
    expect(constructibilityWarnings([], [commune(true)])[0]).toMatch(/^Beaumont relève/);
    expect(constructibilityWarnings([], [commune(true, null)])[0]).toMatch(/^37021 relève/);
  });
});
