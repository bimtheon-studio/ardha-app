// Règlement écrit d'un document d'urbanisme (PDF publié avec le document sur la Géoplateforme) : le
// haut de chaque page, pour y repérer les chapitres de zone.
import { getDocument } from 'pdfjs-dist/legacy/build/pdf.mjs';

import { type Http, SourceError } from './http.ts';

const HEAD_LINES = 12;

export class RegulationPdf {
  constructor(private readonly http: Http) {}

  async pageHeads(url: string): Promise<string[]> {
    const source = new URL(url).host;
    const r = await this.http.get({ url, timeoutMs: 60_000 });
    if (r.status !== 200) throw new SourceError(source, 'unavailable', `Règlement écrit : HTTP ${r.status}`);
    const loading = getDocument({ data: new Uint8Array(r.body), verbosity: 0 });
    try {
      const pdf = await loading.promise;
      const heads: string[] = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const { items } = await page.getTextContent();
        const text = items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join('');
        heads.push(text.split('\n').filter((l) => l.trim() !== '').slice(0, HEAD_LINES).join('\n'));
        page.cleanup();
      }
      return heads;
    } catch (error) {
      throw new SourceError(source, 'invalid', `Règlement écrit illisible : ${(error as Error).message}`);
    } finally {
      await loading.destroy();
    }
  }
}
