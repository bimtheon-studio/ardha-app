// Page Faisabilité d'une étude (F-07) contre une fausse API.
import { FEASIBILITY_DEFAULTS } from '@domain';
import type { Study, StudyFeasibility, StudyZoning } from '@contracts';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { alice, fakeApi, renderAt } from '@/test/helpers';

const ID = '01a0f885-0000-7000-8000-000000000003';
const study: Study = {
  id: ID,
  name: 'Terrain d’essai',
  communeCode: '94046',
  communeName: 'Maisons-Alfort',
  addressLabel: null,
  parcelCount: 1,
  contenance: 800,
  area: 800,
  thumbnailUrl: null,
  createdAt: '2026-10-01T10:00:00Z',
  updatedAt: '2026-10-01T10:00:00Z',
  deletedAt: null,
  purgeAt: null,
  marketRadiusM: 500,
  parcels: [
    {
      id: '94046000AY0096',
      communeCode: '94046',
      prefix: '000',
      section: 'AY',
      number: '0096',
      label: 'AY 96',
      contenance: 800,
      area: 800,
      version: '2026-09-01',
      geometry: { type: 'MultiPolygon', coordinates: [[[[2.4, 48.85], [2.4005, 48.85], [2.4005, 48.8502], [2.4, 48.8502], [2.4, 48.85]]]] },
    },
  ],
  address: null,
  addresses: [],
  chosenAddressId: null,
  nameIsProvisional: false,
  addressPending: false,
  thumbnailPending: false,
  steps: [],
};
const zoning: StudyZoning = { status: 'none', stale: false, requestedAt: null, computedAt: null, error: null, result: null, progress: [], sources: [] };
const empty: StudyFeasibility = { inputs: null, savedAt: null, stale: false };

const api = (first: StudyFeasibility = empty) =>
  fakeApi({
    'GET /api/auth/me': { status: 200, body: alice },
    [`GET /api/studies/${ID}`]: { status: 200, body: study },
    [`GET /api/studies/${ID}/zoning`]: { status: 200, body: zoning },
    [`GET /api/studies/${ID}/feasibility`]: { status: 200, body: first },
    [`PUT /api/studies/${ID}/feasibility`]: (body) => ({ status: 200, body: { inputs: body, savedAt: '2026-12-27T09:00:00Z', stale: false } }),
  });

async function fill(user: ReturnType<typeof userEvent.setup>) {
  for (const [label, value] of [
    ['Hauteur maximale', '9'],
    ['Recul sur voie', '5'],
    ['Recul sur les côtés', '3'],
    ['Recul en fond', '4'],
    ['Prix de vente', '6000'],
    ['Construction HT', '2000'],
    ['Prix du terrain', '300000'],
  ] as const)
    await user.type(screen.getByLabelText(new RegExp(label)), value);
}

describe('page Faisabilité', () => {
  it('ne calcule rien sans règles ni prix, puis montre le bilan et le volume, et enregistre', async () => {
    const calls = api();
    const user = userEvent.setup();
    renderAt(`/studies/${ID}/feasibility`);
    expect(await screen.findByText(/Saisissez la hauteur/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Enregistrer' })).toBeDisabled();
    await fill(user);
    expect(screen.getByText(/Prix de terrain maximal/)).toBeTruthy();
    expect(screen.getByRole('img', { name: 'Volume constructible' })).toBeTruthy();
    const first = screen.getByRole('button', { name: 'Limite 1' });
    const second = screen.getByRole('button', { name: 'Limite 2' });
    await user.click(second);
    expect(second.getAttribute('aria-pressed')).toBe('true');
    second.focus();
    await user.keyboard('{Enter}');
    expect(second.getAttribute('aria-pressed')).toBe('false');
    expect(first.getAttribute('aria-pressed')).toBe('true');
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect(await screen.findByText('Hypothèses enregistrées.')).toBeTruthy();
    await waitFor(() => expect(calls.find((c) => c.key.startsWith('PUT'))?.body).toMatchObject({ maxHeight: 9, habitableRatio: 0.82, footprintRatio: null }));
  });

  it('reprend la saisie enregistrée, cite les règles lues, signale les parcelles modifiées et les refus', async () => {
    const rule = { theme: 'height' as const, value: 9, unit: 'm', quote: 'Hauteur limitée à 9 mètres.', page: 12 };
    const zone = { key: 'z', label: 'UA', longLabel: null, family: null, typeCode: null, documentId: null, approvedAt: null, regulationUrl: null, regulationFile: null, documentPageUrl: null, areaM2: 800, rules: { model: 'essai', url: 'https://exemple.test/r.pdf', rejected: 0, items: [rule, { ...rule, theme: 'parking' as const, value: null, unit: null, page: 13 }] } };
    const read = { ...zoning, status: 'ready', result: { version: 1, communes: [], parcels: [], zones: [zone, { ...zone, key: 'y', rules: null }], documents: { status: 'ok', data: [] }, prescriptions: { status: 'ok', data: [] }, servitudes: { status: 'ok', data: [] } } };
    const inputs = { ...FEASIBILITY_DEFAULTS, maxHeight: 3, setbackStreet: 0, setbackSide: 0, setbackRear: 0, footprintRatio: 0.3, maxDepth: 15, streetEdges: [0], salePriceInclVat: 5000, buildCostPerM2: 2000, landPrice: 0 };
    fakeApi({
      'GET /api/auth/me': { status: 200, body: alice },
      [`GET /api/studies/${ID}`]: { status: 200, body: study },
      [`GET /api/studies/${ID}/zoning`]: { status: 200, body: read },
      [`GET /api/studies/${ID}/feasibility`]: { status: 200, body: { inputs, savedAt: '2026-12-27T09:00:00Z', stale: true } },
      [`PUT /api/studies/${ID}/feasibility`]: { status: 500, body: { message: 'Enregistrement impossible.' } },
    });
    const user = userEvent.setup();
    renderAt(`/studies/${ID}/feasibility`);
    expect(await screen.findByText(/Les parcelles ont changé/)).toBeTruthy();
    expect((await screen.findByRole('link', { name: 'page 12' })).getAttribute('href')).toBe('https://exemple.test/r.pdf#page=12');
    expect(screen.getByText(/1 niveau de 3 m/)).toBeTruthy();
    expect(screen.getByText(/L’emprise maximale limite le bâti/)).toBeTruthy();
    const first = screen.getByRole('button', { name: 'Limite 1' });
    await user.click(first);
    await user.keyboard('a');
    fireEvent.change(screen.getByRole('slider'), { target: { value: '200' } });
    await user.click(screen.getByRole('button', { name: 'Enregistrer' }));
    expect((await screen.findByRole('alert')).textContent).toBe('Enregistrement impossible.');
    await user.clear(screen.getByLabelText(/Prix du terrain/));
    await user.clear(screen.getByLabelText(/Prix de vente/));
    expect(screen.getByText(/Saisissez la hauteur/)).toBeTruthy();
  });

  it('dit que l’étude est introuvable', async () => {
    fakeApi({
      'GET /api/auth/me': { status: 200, body: alice },
      [`GET /api/studies/${ID}`]: { status: 404, body: { message: 'Étude introuvable.' } },
      [`GET /api/studies/${ID}/zoning`]: { status: 200, body: zoning },
      [`GET /api/studies/${ID}/feasibility`]: { status: 404, body: { message: 'Étude introuvable.' } },
    });
    renderAt(`/studies/${ID}/feasibility`);
    expect((await screen.findByRole('alert')).textContent).toBe('Étude introuvable.');
  });
});
