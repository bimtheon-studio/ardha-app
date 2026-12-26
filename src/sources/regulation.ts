// Règlement écrit d'un document d'urbanisme (PDF publié avec le document sur la Géoplateforme) : le
// haut de chaque page, pour y repérer les chapitres de zone.
import { type Http, SourceError } from './http.ts';

const HEAD_LINES = 12;
/** Au-delà, la lecture prendrait trop de mémoire au worker (24 Mo en demandent déjà environ 300). */
const MAX_BYTES = 40 * 1024 * 1024;

export class RegulationPdf {
  constructor(private readonly http: Http) {}

  async pageHeads(url: string): Promise<string[]> {
    const source = new URL(url).host;
    const r = await this.http.get({ url, timeoutMs: 60_000 });
    if (r.status !== 200) throw new SourceError(source, 'unavailable', `Règlement écrit : HTTP ${r.status}`);
    if (r.body.length > MAX_BYTES) throw new SourceError(source, 'invalid', 'Règlement écrit trop volumineux pour être lu.');
    // Chargé au premier règlement seulement : la bibliothèque pèse une cinquantaine de Mo en mémoire.
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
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
