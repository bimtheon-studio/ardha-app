// Page Urbanisme d'une étude (F-03) contre une fausse API.
import type { Study, StudyZoning, ZoningResult } from '@contracts';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { alice, fakeApi, renderAt } from '@/test/helpers';

afterEach(() => vi.unstubAllGlobals());

const ID = '01a0f885-0000-7000-8000-000000000003';
const ok = <T,>(data: T) => ({ status: 'ok' as const, data });
const off = { status: 'unavailable' as const, error: 'HTTP 503' };

const study: Study = {
  id: ID,
  name: '2 Rue Étienne Dolet, Maisons-Alfort',
  communeCode: '94046',
  communeName: 'Maisons-Alfort',
  addressLabel: null,
  parcelCount: 2,
  contenance: 480,
  area: 480,
  thumbnailUrl: null,
  createdAt: '2026-10-01T10:00:00Z',
  updatedAt: '2026-10-01T10:00:00Z',
  deletedAt: null,
  purgeAt: null,
  marketRadiusM: 500,
  parcels: [],
  address: null,
  addresses: [],
  chosenAddressId: null,
  nameIsProvisional: false,
  addressPending: false,
  thumbnailPending: false,
  steps: [],
};

const result: ZoningResult = {
  version: 1,
  communes: [{ code: '94046', name: 'Maisons-Alfort', rnu: ok(false) }],
  parcels: [
    { id: '94046000AY0096', label: 'AY 96', communeCode: '94046', areaM2: 240, zones: ok([{ key: 'd|UA', share: 1 }]) },
    { id: '94046000AY0097', label: 'AY 97', communeCode: '94046', areaM2: 240, zones: ok([]) },
  ],
  zones: [{ key: 'd|UA', label: 'UA', longLabel: 'Centre ancien', family: 'U', typeCode: 'U', documentId: 'd', approvedAt: '01/01/2024', regulationUrl: 'https://exemple.test/reglement.pdf', regulationFile: null, documentPageUrl: null, areaM2: 240, rules: { model: 'essai', url: 'https://exemple.test/reglement.pdf', rejected: 0, items: [{ theme: 'height', value: 12, unit: 'm', quote: 'La hauteur est limitée à 12 mètres.', page: 42 }] }, regulationChapter: { url: 'https://exemple.test/reglement.pdf', page: 41 } }],
  documents: ok([{ gpuDocId: 'abc', type: 'PLU', title: 'MAISONS-ALFORT', partition: null, url: 'https://www.geoportail-urbanisme.gouv.fr/document/abc' }]),
  prescriptions: ok([{ key: 'p', label: 'Emplacement réservé', text: 'Élargissement de voie', code: '05', url: null, parcelIds: ['94046000AY0096'] }]),
  servitudes: off,
};

const zoning = (over: Partial<StudyZoning> = {}): StudyZoning => ({
  status: 'ready',
  stale: false,
  requestedAt: '2026-10-01T10:00:00Z',
  computedAt: '2026-10-01T10:00:05Z',
  error: null,
  result,
  progress: [],
  sources: [{ key: 'gpu', label: 'Géoportail de l’urbanisme', url: 'https://www.geoportail-urbanisme.gouv.fr', licence: 'Licence ouverte 2.0' }],
  ...over,
});

function api(first: StudyZoning, then: StudyZoning = first) {
  return fakeApi({
    'GET /api/auth/me': { status: 200, body: alice },
    [`GET /api/studies/${ID}`]: { status: 200, body: study },
    [`GET /api/studies/${ID}/zoning`]: { status: 200, body: first },
    [`POST /api/studies/${ID}/zoning`]: { status: 202, body: then },
  });
}

describe('page Urbanisme', () => {
  it('montre la zone, le règlement officiel et dit ce qui manque', async () => {
    api(zoning());
    renderAt(`/studies/${ID}/urbanism`);
    expect(await screen.findByText('Zone UA')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Lire le règlement officiel/ }).getAttribute('href')).toBe('https://exemple.test/reglement.pdf');
    expect(screen.getByText(/approuvé le 01\/01\/2024/)).toBeTruthy();
    expect(screen.getByText('Règles lues par IA, à vérifier')).toBeTruthy();
    expect(screen.getByText('« La hauteur est limitée à 12 mètres. »')).toBeTruthy();
    expect(screen.getByRole('link', { name: /Page 42/ }).getAttribute('href')).toBe('https://exemple.test/reglement.pdf#page=42');
    expect(screen.getByText('Emplacement réservé')).toBeTruthy();
    const servitudes = screen.getByRole('region', { name: 'Servitudes d’utilité publique' });
    expect(within(servitudes).getByText(/Indisponible \(source muette\)/)).toBeTruthy();
    expect(within(screen.getByRole('region', { name: 'Par parcelle' })).getByText('aucune zone publiée')).toBeTruthy();
    expect(screen.getByText(/certificat d’urbanisme/)).toBeTruthy();
  });

  it('dit qu’une étape a manqué une fois l’analyse finie', async () => {
    const step = { key: 'chapters', label: 'Chapitre du règlement pour chaque zone', state: 'unavailable' as const, detail: 'Le règlement écrit n’a pas pu être lu', startedAt: null, finishedAt: null };
    api(zoning({ progress: [step] }));
    renderAt(`/studies/${ID}/urbanism`);
    expect(await screen.findByText(/Le règlement écrit n’a pas pu être lu/)).toBeTruthy();
  });

  it('lance l’analyse à la première ouverture', async () => {
    const calls = api(zoning({ status: 'none', result: null, computedAt: null }), zoning());
    renderAt(`/studies/${ID}/urbanism`);
    expect(await screen.findByText('Zone UA')).toBeTruthy();
    expect(calls.filter((c) => c.key.startsWith('POST'))).toEqual([{ key: `POST /api/studies/${ID}/zoning`, body: { force: false } }]);
  });

  it('signale le règlement national et une analyse périmée, et recalcule à la demande', async () => {
    const rnu: ZoningResult = { ...result, communes: [{ code: '37023', name: 'Beaumont-Village', rnu: ok(true) }], zones: [], parcels: [result.parcels[1]!], documents: ok([]) };
    const calls = api(zoning({ result: rnu, stale: true }));
    renderAt(`/studies/${ID}/urbanism`);
    expect(await screen.findByText(/règlement national d’urbanisme \(RNU/)).toBeTruthy();
    expect(screen.getByText(/Aucune zone publiée sur ces parcelles/)).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('Les parcelles ont changé');
    await userEvent.click(within(screen.getByRole('alert')).getByRole('button', { name: 'Recalculer' }));
    await waitFor(() => expect(calls.some((c) => c.key.startsWith('POST'))).toBe(true));
  });

  const renderZone = (over: Partial<ZoningResult['zones'][number]>) => {
    api(zoning({ result: { ...result, zones: [{ ...result.zones[0]!, regulationUrl: null, documentPageUrl: 'https://exemple.test/document', ...over }] } }));
    return renderAt(`/studies/${ID}/urbanism`);
  };

  it('dit ce qui manque : règlement non publié, zones sans réponse, rien de publié', async () => {
    const bare: ZoningResult = {
      ...result,
      parcels: [result.parcels[0]!],
      zones: [{ ...result.zones[0]!, family: null, longLabel: null, approvedAt: null, regulationUrl: null }],
      prescriptions: ok([]),
      servitudes: ok([{ key: 's', label: 'Abords', text: null, code: null, url: 'https://exemple.test/sup', parcelIds: ['inconnue'] }]),
      documents: ok([{ gpuDocId: 'xyz', type: null, title: null, partition: null, url: 'https://exemple.test/xyz' }]),
    };
    api(zoning({ result: bare }));
    const view = renderAt(`/studies/${ID}/urbanism`);
    expect(await screen.findByText(/ne publie pas de lien vers le règlement/)).toBeTruthy();
    expect(screen.getByText(/Cela ne prouve pas qu’il n’en existe pas/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Voir le texte/ })).toBeTruthy();
    expect(screen.getByText('Parcelles : inconnue')).toBeTruthy();
    expect(screen.getByRole('link', { name: /xyz/ })).toBeTruthy();
    view.unmount();

    const page = renderZone({ regulationFile: 'reglement.pdf' });
    expect(await screen.findByText(/Le règlement est le fichier reglement\.pdf\. Approuvé le 01\/01\/2024/)).toBeTruthy();
    expect(screen.getByRole('link', { name: /Ouvrir le document d’urbanisme/ }).getAttribute('href')).toBe('https://exemple.test/document');
    page.unmount();
    const unnamed = renderZone({ regulationFile: null, approvedAt: null });
    expect(await screen.findByText('Le règlement s’y trouve.')).toBeTruthy();
    unnamed.unmount();

    api(zoning({ result: { ...result, parcels: [{ ...result.parcels[0]!, zones: off }], zones: [], documents: off } }));
    renderAt(`/studies/${ID}/urbanism`);
    expect(within(await screen.findByRole('region', { name: 'Zones' })).getByText(/Indisponible/)).toBeTruthy();
  });

  it('montre ce qui a répondu et signale la parcelle et la commune sans réponse', async () => {
    api(zoning({ result: { ...result, communes: [{ code: '94046', name: null, rnu: off }], parcels: [result.parcels[0]!, { ...result.parcels[1]!, zones: off }] } }));
    renderAt(`/studies/${ID}/urbanism`);
    expect(await screen.findByText('Zone UA')).toBeTruthy();
    expect(screen.getByRole('alert').textContent).toContain('pas de réponse pour AY 97');
    expect(screen.getByRole('note').textContent).toContain('94046 : RNU indisponible');
    expect(within(screen.getByRole('region', { name: 'Par parcelle' })).getByText('indisponible')).toBeTruthy();
  });

  it('ne conclut pas à l’absence de zone quand une parcelle n’a pas répondu', async () => {
    api(zoning({ result: { ...result, zones: [], parcels: [result.parcels[1]!, { ...result.parcels[0]!, zones: off }] } }));
    renderAt(`/studies/${ID}/urbanism`);
    expect(await screen.findByText(/Aucune zone publiée sur les parcelles qui ont répondu/)).toBeTruthy();
  });

  it('montre un échec, puis recalcule', async () => {
    const calls = api(zoning({ status: 'failed', result: null, computedAt: null, error: 'L’analyse d’urbanisme a échoué.' }));
    renderAt(`/studies/${ID}/urbanism`);
    expect((await screen.findByRole('alert')).textContent).toContain('a échoué');
    await userEvent.click(screen.getByRole('button', { name: /Recalculer/ }));
    await waitFor(() => expect(calls.find((c) => c.key.startsWith('POST'))?.body).toEqual({ force: true }));
  });

  it('suit le calcul en cours', async () => {
    api(zoning({ status: 'running', result: null, computedAt: null }));
    renderAt(`/studies/${ID}/urbanism`);
    expect(await screen.findByText('Analyse en cours…')).toBeTruthy();
    expect(screen.getByText('Préparation du calcul…')).toBeTruthy();
  });

  it('dit qu’une étude est introuvable', async () => {
    fakeApi({
      'GET /api/auth/me': { status: 200, body: alice },
      [`GET /api/studies/${ID}`]: { status: 404, body: { message: 'Étude inconnue.' } },
      [`GET /api/studies/${ID}/zoning`]: { status: 404, body: { message: 'Étude inconnue.' } },
    });
    renderAt(`/studies/${ID}/urbanism`);
    expect(await screen.findByText('Étude introuvable')).toBeTruthy();
  });
});
