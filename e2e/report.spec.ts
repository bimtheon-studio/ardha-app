// Rapport (F-08) de bout en bout, dans Chromium : on part d'une étude neuve, on lance les analyses
// depuis le rapport, on saisit la faisabilité, et le PDF se télécharge, fabriqué par le worker.
import { readFile } from 'node:fs/promises';

import { expect, test } from '@playwright/test';

import { offlineTiles, signUp } from './helpers.ts';

test('rapport de Maisons-Alfort AY96 + AY97 : manques, analyses, faisabilité, PDF', async ({ page }) => {
  test.setTimeout(60_000);
  await offlineTiles(page);
  await signUp(page);
  const r = await page.request.post('/api/studies', { data: { parcelIds: ['94046000AY0096', '94046000AY0097'] } });
  const { id } = (await r.json()) as { id: string };

  await page.goto(`/studies/${id}`);
  await page.getByRole('link', { name: 'Rapport' }).click();
  const todo = page.getByRole('region', { name: 'Avant de remettre ce rapport' });
  await expect(todo).toContainText('Urbanisme : analyse pas encore faite');
  await todo.getByRole('button', { name: 'Lancer les analyses incomplètes' }).click();
  await expect(page.getByRole('region', { name: 'Urbanisme' })).toContainText('Zone UA', { timeout: 30_000 });
  await expect(page.getByRole('region', { name: 'Prix du marché' })).toContainText('Médiane', { timeout: 30_000 });
  await expect(page.getByRole('region', { name: 'Risques' })).toContainText('AY 96', { timeout: 30_000 });

  await page.request.put(`/api/studies/${id}/feasibility`, {
    data: {
      maxHeight: 12, setbackStreet: 0, setbackSide: 0, setbackRear: 3, footprintRatio: null, maxDepth: null, streetEdges: null, habitableRatio: 0.82, salePriceInclVat: 7000,
      salesVatRate: 0.2, buildCostPerM2: 2200, feesRate: 0.12, marketingRate: 0.04, financingRate: 0.05, acquisitionRate: 0.075, otherCosts: 0, landPrice: 400000, targetMarginRate: 0.1,
    },
  });
  await page.reload();
  await expect(page.getByRole('region', { name: 'Faisabilité' })).toContainText('Prix de terrain maximal');
  await page.screenshot({ path: test.info().outputPath('rapport.png'), fullPage: true });

  const downloading = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Télécharger le PDF' }).click();
  const download = await downloading;
  expect(download.suggestedFilename()).toMatch(/^Rapport - .+\.pdf$/);
  const file = test.info().outputPath('rapport.pdf');
  await download.saveAs(file);
  expect((await readFile(file)).subarray(0, 5).toString()).toBe('%PDF-');

  // Sur mobile, sans défilement horizontal.
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
