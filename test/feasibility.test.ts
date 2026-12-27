// Intégration de la faisabilité (F-07) : API et CLI sur une parcelle réelle du cadastre.
import { CommandTestFactory } from 'nest-commander-testing';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { CliModule } from '../src/cli/cli.module.ts';
import type { Study, StudyFeasibility } from '../src/contracts/index.ts';
import { seedParcels } from './reference.ts';
import { signedIn } from './session.ts';
import { createTestApp, type TestApp } from './test-app.ts';

const AY96 = '94046000AY0096';
const AY97 = '94046000AY0097';
const inputs = {
  maxHeight: 12,
  setbackStreet: 0,
  setbackSide: 0,
  setbackRear: 3,
  footprintRatio: null,
  maxDepth: null,
  streetEdges: null,
  habitableRatio: 0.82,
  salePriceInclVat: 6000,
  salesVatRate: 0.2,
  buildCostPerM2: 2000,
  feesRate: 0.12,
  marketingRate: 0.04,
  financingRate: 0.05,
  acquisitionRate: 0.075,
  otherCosts: 0,
  landPrice: 300_000,
  targetMarginRate: 0.1,
};

let t: TestApp;
let cookie: string;
let id: string;
const http = () => request(t.app.getHttpServer());
const get = (path: string) => http().get(path).set('Cookie', cookie);
const put = (path: string, body: object) => http().put(path).set('Cookie', cookie).send(body);
const study = async () => (await get(`/api/studies/${id}`)).body as Study;

async function cli(...args: string[]): Promise<string> {
  const lines: string[] = [];
  const log = vi.spyOn(console, 'log').mockImplementation((s: string) => void lines.push(s));
  try {
    const app = await CommandTestFactory.createTestingCommand({ imports: [CliModule.forConfig(t.config)] }).compile();
    await CommandTestFactory.run(app, args);
    await app.close();
    return lines.join('\n');
  } finally {
    log.mockRestore();
  }
}

beforeAll(async () => {
  t = await createTestApp({ worker: true });
  await t.resetReference();
  await seedParcels(t.worker!, [AY96, AY97]);
  cookie = await signedIn(t);
  id = ((await http().post('/api/studies').set('Cookie', cookie).send({ parcelIds: [AY96] })).body as Study).id;
}, 60_000);
afterAll(() => t.close());

describe('faisabilité d’une étude', () => {
  it('rien de saisi, puis enregistrement et étape faite ; périmée si les parcelles changent', async () => {
    expect((await get(`/api/studies/${id}/feasibility`)).body).toEqual({ inputs: null, savedAt: null, stale: false });
    expect(await cli('feasibility:show', id)).toContain('aucune hypothèse');

    const saved = await put(`/api/studies/${id}/feasibility`, inputs);
    expect(saved.status).toBe(200);
    expect((saved.body as StudyFeasibility).inputs).toEqual(inputs);
    expect((await study()).steps.find((s) => s.key === 'feasibility')?.state).toBe('done');

    await http().put(`/api/studies/${id}/parcels/${AY97}`).set('Cookie', cookie);
    expect((await get(`/api/studies/${id}/feasibility`)).body).toMatchObject({ stale: true });
    expect((await study()).steps.find((s) => s.key === 'feasibility')?.state).toBe('todo');
    expect(await cli('feasibility:show', id)).toContain('périmée');
  });

  it('refuse des hypothèses invalides et l’étude d’un autre', async () => {
    const bad = await put(`/api/studies/${id}/feasibility`, { ...inputs, maxHeight: -1 });
    expect(bad.status).toBe(400);
    const other = await signedIn(t, 'bob@exemple.fr');
    expect((await http().get(`/api/studies/${id}/feasibility`).set('Cookie', other)).status).toBe(404);
  });

  it('ligne de commande : saisir et lire le bilan', async () => {
    const out = await cli('feasibility:set', id, 'maxHeight=9', 'footprintRatio=0.4', 'streetEdges=0');
    expect(out).toContain('Prix de terrain maximal');
    expect(out).toContain('3 niveau(x)');
    const json = JSON.parse(await cli('feasibility:show', id, '--json')) as { result: { levels: number } };
    expect(json.result.levels).toBe(3);
    const before = (await get(`/api/studies/${id}/feasibility`)).body as StudyFeasibility;
    await cli('feasibility:set', id, 'inconnu=1');
    await cli('feasibility:set', id, 'maxHeight=-1');
    process.exitCode = 0;
    expect((await get(`/api/studies/${id}/feasibility`)).body).toEqual(before);
  });
});
