import { describe, expect, it } from 'vitest';

import { chapterChunks, verifyRules } from './rules.ts';

// Pages écrites pour le test, à la manière d'un article de règlement.
const pages = ['Sommaire', 'ARTICLE UA 4\nLa hauteur maximale des constructions est\nfixée à 12 mètres.', 'L’emprise au sol est limitée à 40 % de l’unité foncière.', 'CHAPITRE UB'];

describe('règles d’une zone', () => {
  it('découpe le chapitre par pages entières, jusqu’au chapitre suivant', () => {
    expect(chapterChunks(pages, 2, 4)).toEqual([{ pages: [{ page: 2, text: pages[1] }, { page: 3, text: pages[2] }] }]);
    expect(chapterChunks(pages, 2, 4, { maxChars: 10 }).map((c) => c.pages.map((p) => p.page))).toEqual([[2], [3]]);
    expect(chapterChunks(pages, 2, null, { maxPages: 1 })).toHaveLength(1);
  });

  it('lit « 1 200 » comme un seul nombre', () => {
    const text = [{ page: 1, text: 'L’emprise au sol est limitée à 1\u00a0200 mètres carrés.' }];
    const rule = (value: number) => ({ theme: 'footprint' as const, value, unit: 'm²', quote: 'L’emprise au sol est limitée à 1 200 mètres carrés.' });
    expect(verifyRules([rule(1200), rule(200), rule(1)], text).rules.map((r) => r.value)).toEqual([1200]);
  });

  it('ne garde qu’une règle dont la citation est dans le texte, avec sa page', () => {
    const { rules, rejected } = verifyRules(
      [
        { theme: 'height', value: 12, unit: 'm', quote: "La hauteur maximale des constructions est fixée à 12 mètres." },
        { theme: 'footprint', value: 40, unit: '%', quote: "L'emprise au sol est limitée à 40 % de l'unité foncière." },
        // Inventée.
        { theme: 'parking', value: 1, unit: 'place', quote: 'Une place de stationnement par logement.' },
        // Valeur qui ne figure pas dans la citation.
        { theme: 'height', value: 15, unit: 'm', quote: 'La hauteur maximale des constructions est fixée à 12 mètres.' },
        { theme: 'other', value: null, unit: null, quote: 'UA' },
        // Une valeur, mais aucun nombre dans la citation.
        { theme: 'height', value: 3, unit: 'm', quote: 'La hauteur maximale des constructions est' },
      ],
      chapterChunks(pages, 2, 4)[0]!.pages,
    );
    expect(rules.map((r) => [r.theme, r.value, r.page])).toEqual([['height', 12, 2], ['footprint', 40, 3]]);
    expect(rejected).toBe(4);
  });
});
