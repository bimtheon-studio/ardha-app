import { describe, expect, it } from 'vitest';

import { chapterChunks, ruleLabel, ruleSector, ruleValue, verifyRules } from './rules.ts';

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

  it('retire une valeur sans unité du thème et reclasse les clôtures et les distances entre bâtiments', () => {
    const cases = [
      ['other', 5, 'abri', 'Le nombre d’abris est limité dans la limite de 5 abris par unité foncière.'],
      ['footprint', 2, null, 'Le nombre de nouvelles annexes est limité à 2 annexes.'],
      ['height', 2, 'mètres', 'La hauteur maximale des clôtures est limitée à 2 mètres.'],
      ['setback_boundary', 50, 'm', 'à une distance maximale de 50 mètres d’un des bâtiments du site.'],
      ['setback_road', 5, 'm', 'Les bâtiments s’implantent à 5 mètres en recul de l’alignement.'],
      ['setback_road', 4, 'm', 'Les annexes sont à 4 mètres de la construction principale.'],
      ['height', 3, 'niveaux', 'La hauteur des constructions ne peut excéder 3 niveaux.'],
    ] as const;
    const proposed = cases.map(([theme, value, unit, quote]) => ({ theme, value, unit, quote }));
    const { rules } = verifyRules(proposed, [{ page: 1, text: cases.map((c) => c[3]).join('\n') }]);
    expect(rules.map((r) => [r.theme, ruleValue(r)])).toEqual([
      ['other', ''], ['footprint', ''], ['other', '2 m'], ['other', '50 m'], ['setback_road', '5 m'], ['other', '4 m'], ['height', '3 niveaux'],
    ]);
  });

  it('dit à quel secteur se limite une ligne de tableau', () => {
    expect(ruleSector('Al 5 niveaux sauf impératifs techniques.')).toBe('Al');
    expect(ruleSector('Aa, Aenr, Aep et Agi Non réglementée')).toBe('Aa, Aenr, Aep et Agi');
    expect(ruleSector('Aa, Aep, et Al 2 000 m²')).toBe('Aa, Aep, et Al');
    expect(ruleSector('Au 1er niveau, la hauteur est limitée.')).toBeNull();
    expect(ruleSector('Ayant une emprise au sol supérieure à 100 m²')).toBeNull();
    expect(ruleLabel({ theme: 'height', quote: 'Atr 9 mètres au faitage.' })).toBe('Hauteur (secteur Atr seulement)');
    expect(ruleValue({ value: 1, unit: 'niveau' })).toBe('1 niveau');
    expect(ruleValue({ value: 2, unit: 'place' })).toBe('2 places');
    expect(ruleValue({ value: 3, unit: null })).toBe('3');
  });
});
