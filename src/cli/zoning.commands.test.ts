// Texte de `zoning:show` pour les cas que la base de test ne produit pas.
import { describe, expect, it } from 'vitest';

import type { StudyZoning, ZoningResult } from '../contracts/index.ts';
import { describeZoning } from './zoning.commands.ts';

const off = { status: 'unavailable' as const, error: 'HTTP 503' };
const ok = <T>(data: T) => ({ status: 'ok' as const, data });
const parcel = { id: '94046000AY0096', label: 'AY 96', communeCode: '94046', areaM2: 100 };

const result: ZoningResult = {
  version: 1,
  communes: [
    { code: '37023', name: null, rnu: ok(true) },
    { code: '94046', name: 'Maisons-Alfort', rnu: off },
    { code: '74010', name: 'Annecy', rnu: ok(false) },
  ],
  parcels: [
    { ...parcel, zones: off },
    { ...parcel, label: 'AY 97', zones: ok([]) },
    { ...parcel, label: 'AY 98', zones: ok([{ key: 'd|UA', share: 0.5 }]) },
  ],
  zones: [{ key: 'd|UA', label: 'UA', longLabel: null, family: null, typeCode: null, documentId: null, approvedAt: null, regulationUrl: null, regulationFile: 'reglement.pdf', documentPageUrl: 'https://exemple.test/document', areaM2: 50, rules: { model: 'essai', url: 'https://exemple.test/reglement.pdf', rejected: 0, items: [{ theme: 'height', value: 12, unit: 'm', quote: 'La hauteur est limitée à 12 mètres.', page: 42 }] }, regulationChapter: { url: 'https://exemple.test/reglement.pdf', page: 41 } }],
  documents: off,
  prescriptions: off,
  servitudes: ok([]),
};

const zoning = (over: Partial<StudyZoning> = {}): StudyZoning => ({
  status: 'ready',
  stale: true,
  requestedAt: '2026-10-01T10:00:00Z',
  computedAt: '2026-10-01T10:00:00Z',
  error: null,
  result,
  progress: [],
  sources: [],
  ...over,
});

describe('describeZoning', () => {
  it('dit ce qui est inconnu, indisponible ou périmé', () => {
    const text = describeZoning(zoning());
    expect(text).toContain('périmée (parcelles modifiées)');
    expect(text).toContain('Hauteur : 12 m (p. 42) « La hauteur est limitée à 12 mètres. »');
    expect(text).toContain('règlement : reglement.pdf, sur https://exemple.test/document');
    expect(text).toContain('37023 : règlement national d’urbanisme (RNU)');
    expect(text).toContain('Maisons-Alfort : RNU inconnu');
    expect(text).toContain('Annecy : document d’urbanisme local');
    expect(text).toContain('Parcelle AY 96 : indisponible');
    expect(text).toContain('Parcelle AY 97 : aucune zone publiée');
    expect(text).toContain('Parcelle AY 98 : UA 50 %');
    expect(text).toContain('Prescriptions : indisponible (HTTP 503)');
    expect(text).toContain('Servitudes : aucune publiée');
    expect(text).toContain('Documents : indisponibles (HTTP 503)');
  });

  it('nomme un document sans titre par son identifiant et un échec par son message', () => {
    const doc = { gpuDocId: 'abc', type: null, title: null, partition: null, url: 'https://exemple.test/abc' };
    const constraint = { key: 'k', label: 'Alignement', text: null, code: null, url: null, parcelIds: ['x'] };
    const text = describeZoning(zoning({ stale: false, result: { ...result, documents: ok([doc]), servitudes: ok([constraint]) } }));
    expect(text).toContain('Document abc : https://exemple.test/abc');
    expect(text).toContain('    Alignement (1 parcelle(s))');
    const failed = describeZoning(
      zoning({ status: 'failed', result: null, computedAt: null, error: 'panne', progress: [{ key: 'zones', label: 'Zones', state: 'running', detail: null, startedAt: null, finishedAt: null }] }),
    );
    expect(failed).toContain('erreur : panne');
    expect(failed).toContain('Déroulé :');
  });
});
