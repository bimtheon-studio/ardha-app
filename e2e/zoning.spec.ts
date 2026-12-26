// Urbanisme (F-03) de bout en bout, dans Chromium : l'analyse se lance à l'ouverture de l'étape, le
// worker interroge le Géoportail de l'urbanisme (réponses enregistrées), la page montre la zone, le
// règlement, les prescriptions et les servitudes.
import { expect, test } from '@playwright/test';

import { offlineTiles, signUp } from './helpers.ts';

test('l’étape Urbanisme de Maisons-Alfort AY96 + AY97 : zone UA, règlement, servitudes', async ({ page }) => {
  await offlineTiles(page);
  await signUp(page);
  const r = await page.request.post('/api/studies', { data: { parcelIds: ['94046000AY0096', '94046000AY0097'] } });
  const { id } = (await r.json()) as { id: string };

  await page.goto(`/studies/${id}`);
  await page.getByRole('link', { name: 'Urbanisme' }).click();
  const zones = page.getByRole('region', { name: 'Zones' });
  await expect(zones).toContainText('Zone UA', { timeout: 20_000 });
  await expect(zones).toContainText('200057941_reglement_20261015.pdf');
  await expect(zones.getByRole('link', { name: 'Ouvrir le document d’urbanisme' })).toHaveAttribute('href', /geoportail-urbanisme\.gouv\.fr\/document\/1989b25c/);
  await expect(page.getByRole('region', { name: 'Servitudes d’utilité publique' })).toContainText('Château du Réghat');
  await expect(page.getByText('Indisponible (source muette)')).toHaveCount(0);

  // Sur mobile, sans défilement horizontal.
  await page.setViewportSize({ width: 375, height: 800 });
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);

  await page.getByRole('link', { name: 'Retour à l’étude' }).click();
  await expect(page.getByRole('listitem').filter({ has: page.getByRole('link', { name: 'Urbanisme', exact: true }) })).toContainText('faite');
});
