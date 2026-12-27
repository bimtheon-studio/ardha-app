// Faisabilité (F-07) de bout en bout, dans Chromium : la saisie donne le bilan et le volume, et se
// retrouve après rechargement.
import { expect, test } from '@playwright/test';

import { offlineTiles, signUp } from './helpers.ts';

test('faisabilité de Maisons-Alfort AY96 + AY97 : bilan, plan, volume et enregistrement', async ({ page }) => {
  await offlineTiles(page);
  await signUp(page);
  const r = await page.request.post('/api/studies', { data: { parcelIds: ['94046000AY0096', '94046000AY0097'] } });
  const { id } = (await r.json()) as { id: string };

  await page.goto(`/studies/${id}/feasibility`);
  for (const [label, value] of [
    ['Hauteur maximale', '12'],
    ['Recul sur voie', '0'],
    ['Recul sur les côtés', '0'],
    ['Recul en fond', '3'],
    ['Prix de vente', '7000'],
    ['Construction HT', '2200'],
    ['Prix du terrain', '400000'],
  ] as const)
    await page.getByLabel(label).fill(value);

  await expect(page.getByRole('region', { name: 'Bilan' })).toContainText('Prix de terrain maximal');
  await expect(page.getByRole('img', { name: 'Volume constructible' })).toBeVisible();
  await page.screenshot({ path: test.info().outputPath('faisabilite.png'), fullPage: true });
  await page.getByRole('button', { name: 'Enregistrer' }).click();
  await expect(page.getByText('Hypothèses enregistrées.')).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Prix de vente')).toHaveValue('7000');

  // Sur mobile, sans défilement horizontal.
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
