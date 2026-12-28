import { describe, expect, it } from 'vitest';

import type { MarketResult, RisksResult, StudyFeasibility, StudyMarket, StudyRisks, StudyZoning, ZoningResult } from '../contracts/index.ts';
import { reportGaps } from './report-gaps.ts';

const ok = <T>(data: T) => ({ status: 'ok' as const, data });
const off = { status: 'unavailable' as const, error: 'HTTP 503' };

const zoningResult = {
  communes: [{ code: '94046', name: 'Maisons-Alfort', rnu: ok(false) }],
  parcels: [{ id: 'a', label: 'AY 96', zones: ok([]) }],
  zones: [{ label: 'UA', rules: { items: [{ theme: 'height' }] } }],
  prescriptions: ok([]),
  servitudes: ok([]),
  documents: ok([]),
} as unknown as ZoningResult;
const risksResult = {
  communes: [{ code: '94046', name: null, radon: ok(1), seismic: ok(1), hazards: ok([]), plans: ok([]), catnat: ok({}) }],
  parcels: [{ label: 'AY 96', clay: ok(null), flood: ok({}), elevation: ok(null) }],
  cavities: ok({}),
  installations: ok({}),
  pollutedSites: ok({}),
  hydrants: ok({}),
} as unknown as RisksResult;
const marketResult = { covered: true, dvf: ok({}), newBuild: ok({}), permits: ok({}), indices: ok([]) } as unknown as MarketResult;

const ready = <T>(result: T) => ({ status: 'ready', stale: false, result, newerData: false });
const input = (over: { zoning?: object; risks?: object; market?: object; feasibility?: object } = {}) => ({
  zoning: { ...ready(zoningResult), ...over.zoning } as unknown as StudyZoning,
  risks: { ...ready(risksResult), ...over.risks } as unknown as StudyRisks,
  market: { ...ready(marketResult), ...over.market } as unknown as StudyMarket,
  feasibility: { inputs: {}, stale: false, ...over.feasibility } as unknown as StudyFeasibility,
});
const texts = (i: ReturnType<typeof input>) => reportGaps(i).map((g) => `${g.kind} ${g.text}`);

describe('manques du rapport', () => {
  it('rien ne manque quand tout est calculé, à jour et répondu', () => {
    expect(reportGaps(input())).toEqual([]);
  });

  it('signale ce que la faisabilité ne voit pas : zone agricole et règlement national', () => {
    const zoning = { ...zoningResult, communes: [{ code: '37021', name: 'Beaumont', rnu: ok(true) }], zones: [{ label: 'A', family: 'A', rules: { items: [{ theme: 'height' }] } }] };
    const found = texts(input({ zoning: { result: zoning } }));
    expect(found).toHaveLength(2);
    expect(found[0]).toContain('manual Zone A agricole');
    expect(found[1]).toContain('règlement national d’urbanisme');
  });

  it('analyse jamais faite, en cours, en échec ou périmée', () => {
    expect(texts(input({ zoning: { status: 'none' }, risks: { status: 'running' }, market: { status: 'failed' } }))).toEqual([
      'todo Urbanisme : analyse pas encore faite.',
      'computing Risques : calcul en cours.',
      'todo Prix du marché : la dernière analyse a échoué.',
    ]);
    expect(texts(input({ zoning: { stale: true }, risks: { status: 'queued' }, market: { result: null } }))).toEqual([
      'todo Urbanisme : les parcelles ou le rayon ont changé depuis l’analyse.',
      'computing Risques : calcul en cours.',
      'todo Prix du marché : analyse à refaire.',
    ]);
    expect(texts(input({ zoning: { result: null }, risks: { result: null } }))).toEqual(['todo Urbanisme : analyse à refaire.', 'todo Risques : analyse à refaire.']);
  });

  it('nomme chaque source sans réponse, avec les parcelles et communes concernées', () => {
    const zoning = {
      ...zoningResult,
      communes: [{ code: '94046', name: null, rnu: off }],
      parcels: [
        { label: 'AY 96', zones: off },
        { label: 'AY 97', zones: off },
      ],
      zones: [{ label: 'UA' }, { label: 'N', rules: { items: [] } }],
      servitudes: off,
    };
    const risks = { ...risksResult, parcels: [{ label: 'AY 96', clay: off, flood: ok({}), elevation: ok(null) }], hydrants: off };
    const market = { ...marketResult, covered: false, newBuild: off };
    expect(texts(input({ zoning: { result: zoning }, risks: { result: risks }, market: { result: market, newerData: true } }))).toEqual([
      'retry Zonage : source sans réponse (AY 96, AY 97).',
      'retry Règlement national d’urbanisme : source sans réponse (94046).',
      'retry Servitudes d’utilité publique : source sans réponse.',
      'manual Règles chiffrées non lues pour la zone UA, N : à relever dans le règlement.',
      'retry Argiles : source sans réponse (AY 96).',
      'retry Bornes incendie : source sans réponse.',
      'retry Prix du neuf (ECLN) : source sans réponse.',
      'manual Ventes foncières : DVF ne couvre pas ce département.',
      'retry Ventes foncières : des données plus récentes sont disponibles.',
    ]);
  });

  it('faisabilité absente ou périmée', () => {
    expect(texts(input({ feasibility: { inputs: null } }))).toEqual(['manual Faisabilité : aucune hypothèse saisie.']);
    expect(texts(input({ feasibility: { stale: true } }))).toEqual(['manual Faisabilité : les parcelles ont changé, hypothèses à revoir et enregistrer.']);
  });
});
