import { describe, expect, it } from 'vitest';

import { chapterFor, zoneChapters } from './regulation.ts';

// Têtes de page relevées dans le règlement du PLUi Paris Est Marne&Bois (26/12/2026).
const cover = (...title: string[]) => ['PLAN LOCAL D’URBANISME INTERCOMMUNAL', '5. RÈGLEMENT ÉCRIT', ...title, 'Établissement Public Territorial'].join('\n');

describe('chapitres du règlement', () => {
  it('reconnaît « 7. LA ZONE A », comme dans le PLUi de Chinon Vienne et Loire', () => {
    expect(zoneChapters(['7. LA ZONE A\nCaractère de la zone', '8. LA ZONE N\n'])).toEqual([
      { code: 'A', page: 1 },
      { code: 'N', page: 2 },
    ]);
  });

  it('lit les pages de garde, titre sur une ou deux lignes, et ignore le sommaire', () => {
    const pages = [
      'De 5.2 à 5.11. –règlements de zone :\n  5.2.    Zone urbaine de centralités « UA »\n  5.3.    Zone urbaine mixte « UB »',
      cover('5.2. ZONE URBAINE DE CENTRALITÉS « UA »'),
      'Article 1\nLes règles de la zone UA s’appliquent.',
      cover('5.6. ZONE URBAINE DES FRANGES', 'DU BOIS DE VINCENNES « UF »'),
      cover('5.10. ZONE À URBANISER « 1AU »'),
      'CHAPITRE 3 – DISPOSITIONS APPLICABLES À LA ZONE N\nCaractère de la zone',
      cover('5.2. ZONE URBAINE DE CENTRALITÉS « UA »'),
      'ZONE UB ........................ 12',
    ];
    expect(zoneChapters(pages)).toEqual([
      { code: 'UA', page: 2 },
      { code: 'UF', page: 4 },
      { code: '1AU', page: 5 },
      { code: 'N', page: 6 },
    ]);
  });

  it('lit les titres numérotés ou suivis d’un tiret, relevés à Nantes', () => {
    const running = ['2E PARTIE RÉGLEMENT DE ZONES', '1. LES ZONES URBAINES'];
    expect(
      zoneChapters([
        [...running, 'CHAPITRE A', 'ZONE UM – DESTINATION DES CONSTRUCTIONS'].join('\n'),
        [...running, '1.2 Dispositions applicables à la zone UE', 'La zone UE est dédiée'].join('\n'),
        'La zone US – comme la zone UM – admet les équipements.',
      ]),
    ).toEqual([{ code: 'UM', page: 1 }, { code: 'UE', page: 2 }]);
  });

  it('lit un titre courant « – Zone UA » (Amboise) et la définition d’une zone (Est Ensemble)', () => {
    const running = ['Règlement écrit 30', 'Plan Local d’Urbanisme intercommunal (PLUi)'];
    expect(
      zoneChapters([
        [...running, 'Communauté de Communes du Val d’Amboise (37) - Zone UA', '1. LA ZONE UA'].join('\n'),
        [...running, 'Communauté de Communes du Val d’Amboise (37) - Zone UA'].join('\n'),
        ['161', 'Définition de la zone : la zone UM correspond aux secteurs mixtes'].join('\n'),
      ]),
    ).toEqual([{ code: 'UA', page: 1 }, { code: 'UM', page: 3 }]);
  });

  it('rattache un secteur à son chapitre, sans confondre deux zones', () => {
    const chapters = [{ code: 'U', page: 1 }, { code: 'UA', page: 2 }, { code: 'UP', page: 3 }, { code: 'N', page: 4 }];
    expect(chapterFor('UA', chapters)?.page).toBe(2);
    expect(chapterFor('UAa', chapters)?.page).toBe(2);
    expect(chapterFor('UP1', chapters)?.page).toBe(3);
    expect(chapterFor('UAB', chapters)).toBeNull();
    expect(chapterFor('Nh', chapters)).toBeNull();
    expect(chapterFor('UX', chapters)).toBeNull();
    // Un secteur qui a son propre chapitre le garde.
    expect(chapterFor('UAa1', [...chapters, { code: 'UAa', page: 9 }])?.page).toBe(9);
  });
});
