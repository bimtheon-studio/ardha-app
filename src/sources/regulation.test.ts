import { describe, expect, it } from 'vitest';

import type { Http } from './http.ts';
import { RegulationPdf } from './regulation.ts';

/** Un PDF minimal d'une ligne de texte par page. */
function pdf(...lines: string[]): Buffer {
  const objects = ['<</Type/Catalog/Pages 2 0 R>>', `<</Type/Pages/Kids[${lines.map((_, i) => `${4 + i * 2} 0 R`).join(' ')}]/Count ${lines.length}>>`, '<</Type/Font/Subtype/Type1/BaseFont/Helvetica/Encoding/WinAnsiEncoding>>'];
  lines.forEach((line, i) => {
    const content = `BT /F1 12 Tf 72 700 Td (${line}) Tj ET`;
    objects.push(`<</Type/Page/Parent 2 0 R/MediaBox[0 0 595 842]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + i * 2} 0 R>>`, `<</Length ${content.length}>>\nstream\n${content}\nendstream`);
  });
  return Buffer.from(`%PDF-1.4\n${objects.map((o, i) => `${i + 1} 0 obj\n${o}\nendobj\n`).join('')}trailer\n<</Root 1 0 R>>\n%%EOF`, 'latin1');
}

const read = (status: number, body: Buffer) => new RegulationPdf({ get: async () => ({ status, body }) } as unknown as Http).pageHeads('https://data.geopf.fr/reglement.pdf');

describe('règlement écrit', () => {
  it('rend le haut de chaque page', async () => {
    await expect(read(200, pdf('Sommaire', 'ZONE UA'))).resolves.toEqual(['Sommaire', 'ZONE UA']);
  });

  it('dit pourquoi un règlement ne se lit pas', async () => {
    await expect(read(404, Buffer.from(''))).rejects.toMatchObject({ kind: 'unavailable' });
    await expect(read(200, Buffer.alloc(41 * 1024 * 1024))).rejects.toThrow('trop volumineux');
    await expect(read(200, Buffer.from('<html>maintenance</html>'))).rejects.toMatchObject({ kind: 'invalid', source: 'data.geopf.fr' });
  });
});
