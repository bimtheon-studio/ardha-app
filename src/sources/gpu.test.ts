// Adaptateur GPU contre un faux HTTP. Les réponses sont écrites à la main d'après la forme GeoJSON de
// l'API Carto ; elles restent à remplacer par des réponses enregistrées (`source:record`).
import { describe, expect, it } from 'vitest';

import { FakeHttp } from '../../test/fake-http.ts';
import { Gpu, GPU_BASE, text } from './gpu.ts';

const bbox = [2.4300006, 48.8, 2.4310001, 48.801] as const;

describe('Gpu', () => {
  it('interroge la couche sur le rectangle de la parcelle, arrondi à 6 décimales vers l’extérieur', async () => {
    const http = new FakeHttp({ [`${GPU_BASE}/zone-urba`]: { json: { features: [{ properties: { libelle: 'UA' }, geometry: { type: 'Polygon', coordinates: [] } }, { properties: null }] } } });
    const found = await new Gpu(http).features('zone-urba', bbox);
    expect(found).toEqual([
      { properties: { libelle: 'UA' }, geometry: { type: 'Polygon', coordinates: [] } },
      { properties: {}, geometry: null },
    ]);
    expect(JSON.parse(new URL(http.calls[0]!).searchParams.get('geom')!).coordinates[0].slice(0, 3)).toEqual([[2.43, 48.8], [2.431001, 48.8], [2.431001, 48.801]]);
  });

  it('dit la source muette ou illisible', async () => {
    const down = new FakeHttp({ [GPU_BASE]: { status: 503, text: 'panne' } });
    await expect(new Gpu(down).features('document', bbox)).rejects.toThrow('HTTP 503');
    const garbled = new FakeHttp({ [GPU_BASE]: { text: '<html>' } });
    await expect(new Gpu(garbled).features('document', bbox)).rejects.toThrow('illisible');
  });

  it('lit le RNU d’une commune, ou rien si le GPU ne la connaît pas', async () => {
    const rnu = new FakeHttp({ [`${GPU_BASE}/municipality`]: { json: { features: [{ properties: { is_rnu: true } }] } } });
    await expect(new Gpu(rnu).isRnu('37023')).resolves.toBe(true);
    const unknown = new FakeHttp({ [`${GPU_BASE}/municipality`]: { json: { features: [] } } });
    await expect(new Gpu(unknown).isRnu('99999')).resolves.toBeNull();
  });

  it('lit un texte parmi plusieurs noms de propriété', () => {
    expect(text({ a: ' ', b: 12 }, 'a', 'b')).toBe('12');
    expect(text({}, 'a')).toBeNull();
  });
});
