// Intégration du rapport (F-08) : API, worker et CLI sur des parcelles réelles, sources enregistrées.
import { mkdtemp, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { getQueueToken } from '@nestjs/bullmq';
import type { Queue } from 'bullmq';
import { CommandTestFactory } from 'nest-commander-testing';
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';
import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { CliModule } from '../src/cli/cli.module.ts';
import type { Study, StudyReport } from '../src/contracts/index.ts';
import { FileStore } from '../src/shared/files.ts';
import { EXPORTS_QUEUE } from '../src/shared/queues.ts';
import { ReportExports } from '../src/studies/report.exports.ts';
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

/** Texte d'un PDF, page par page, à la suite. */
async function textOf(pdf: Buffer): Promise<string> {
  const doc = await getDocument({ data: new Uint8Array(pdf), useSystemFonts: false }).promise;
  const pages = await Promise.all(Array.from({ length: doc.numPages }, async (_, i) => (await (await doc.getPage(i + 1)).getTextContent()).items.map((x) => ('str' in x ? x.str : '')).join(' ')));
  await doc.loadingTask.destroy();
  return pages.join(' ').replace(/\s+/g, ' ');
}

const binary = (res: request.Response, done: (error: Error | null, body: Buffer) => void) => {
  const chunks: Buffer[] = [];
  res.on('data', (c: Buffer) => chunks.push(c));
  res.on('end', () => done(null, Buffer.concat(chunks)));
};

let t: TestApp;
let cookie: string;
let id: string;
const http = () => request(t.app.getHttpServer());
const get = (path: string) => http().get(path).set('Cookie', cookie);
const report = async () => (await get(`/api/studies/${id}/report`)).body as StudyReport;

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

async function computed(): Promise<StudyReport> {
  const end = Date.now() + 40_000;
  for (;;) {
    const r = await report();
    if (!r.gaps.some((g) => g.kind === 'computing') || Date.now() > end) return r;
    await new Promise((res) => setTimeout(res, 50));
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

describe('rapport d’une étude', () => {
  it('dit ce qui manque, puis rassemble les analyses, puis écarte celles qui sont périmées', async () => {
    const empty = await report();
    expect(empty.gaps.map((g) => [g.section, g.kind])).toEqual([
      ['urbanism', 'todo'],
      ['risks', 'todo'],
      ['market', 'todo'],
      ['feasibility', 'manual'],
    ]);
    expect(await cli('report:show', id)).toContain('À compléter avant de le remettre (4)');

    for (const path of ['zoning', 'risks', 'market']) await http().post(`/api/studies/${id}/${path}`).set('Cookie', cookie).send({});
    await http().put(`/api/studies/${id}/feasibility`).set('Cookie', cookie).send(inputs);
    const full = await computed();
    expect(full.zoning.result?.zones[0]?.label).toBe('UA');
    expect(full.risks.result).not.toBeNull();
    expect(full.market.result).not.toBeNull();
    expect(full.gaps.filter((g) => g.kind === 'todo' || g.section === 'feasibility')).toEqual([]);
    const text = await cli('report:show', id);
    expect(text).toContain('prix de terrain maximal');
    expect(text).toContain('Zone UA');

    const pdf = await get(`/api/studies/${id}/report.pdf`).buffer().parse(binary);
    expect([pdf.status, pdf.headers['content-type'], pdf.headers['content-disposition']]).toEqual([200, 'application/pdf', expect.stringContaining('.pdf')]);
    const words = await textOf(pdf.body as Buffer);
    for (const expected of ['Zone UA', 'PRIX DU MARCHÉ', 'Prix de terrain maximal', 'AY 96', 'Page 1 sur']) expect(words).toContain(expected);
    const without = await get(`/api/studies/${id}/report.pdf?balance=0`).buffer().parse(binary);
    expect(await textOf(without.body as Buffer)).not.toContain('Prix de terrain maximal');
    const file = path.join(await mkdtemp(path.join(tmpdir(), 'ardha-pdf-')), 'r.pdf');
    expect(await cli('report:pdf', id, file)).toContain('PDF écrit');
    expect(await textOf(await readFile(file))).toContain('Prix de terrain maximal');
    await cli('report:pdf', id, file, '--no-balance');
    expect(await textOf(await readFile(file))).not.toContain('Prix de terrain maximal');

    await http().put(`/api/studies/${id}/parcels/${AY97}`).set('Cookie', cookie);
    const stale = await report();
    expect([stale.zoning.result, stale.risks.result, stale.risks.axes, stale.market.result, stale.feasibility.inputs]).toEqual([null, null, null, null, null]);
    expect(new Set(stale.gaps.map((g) => g.section))).toEqual(new Set(['urbanism', 'risks', 'market', 'feasibility']));
    const old = await textOf((await get(`/api/studies/${id}/report.pdf`).buffer().parse(binary)).body as Buffer);
    expect(old).not.toContain('Zone UA');
    expect(old).toContain(stale.gaps[0]!.text.slice(0, 20));
    expect(await cli('report:show', id, '--json')).toContain('"gaps"');
  }, 60_000);

  it('dit quand le PDF ne peut pas être fabriqué : worker muet, ou échec', async () => {
    const exports = t.app.get(ReportExports);
    const queue = t.app.get<Queue>(getQueueToken(EXPORTS_QUEUE), { strict: false });
    await queue.pause();
    exports.timeoutMs = 200;
    const late = await get(`/api/studies/${id}/report.pdf`);
    expect([late.status, late.body.message]).toEqual([503, expect.stringContaining('PDF')]);
    await queue.resume();
    exports.timeoutMs = 30_000;
    const put = vi.spyOn(t.worker!.get(FileStore), 'put').mockRejectedValue(new Error('disque plein'));
    expect((await get(`/api/studies/${id}/report.pdf`)).status).toBe(503);
    put.mockRestore();
  });

  it('refuse l’étude d’un autre', async () => {
    const other = await signedIn(t, 'bob@exemple.fr');
    expect((await http().get(`/api/studies/${id}/report`).set('Cookie', other)).status).toBe(404);
    expect((await http().get(`/api/studies/${id}/report.pdf`).set('Cookie', other)).status).toBe(404);
  });
});
