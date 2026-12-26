// Règlement écrit d'un document d'urbanisme (PDF publié avec le document sur la Géoplateforme) : le
// texte de chaque page, pour y repérer les chapitres de zone et en citer les règles.
import { type Http, SourceError } from './http.ts';

/** Au-delà, la lecture prendrait trop de mémoire au worker (24 Mo en demandent déjà environ 300). */
const MAX_BYTES = 40 * 1024 * 1024;

export class RegulationPdf {
  constructor(private readonly http: Http) {}

  async pages(url: string): Promise<string[]> {
    const source = new URL(url).host;
    const r = await this.http.get({ url, timeoutMs: 60_000, maxBytes: MAX_BYTES });
    if (r.status !== 200) throw new SourceError(source, 'unavailable', `Règlement écrit : HTTP ${r.status}`);
    if (r.body.length > MAX_BYTES) throw new SourceError(source, 'invalid', 'Règlement écrit trop volumineux pour être lu.');
    // Chargé au premier règlement seulement : la bibliothèque pèse une cinquantaine de Mo en mémoire.
    const { getDocument } = await import('pdfjs-dist/legacy/build/pdf.mjs');
    const loading = getDocument({ data: new Uint8Array(r.body), verbosity: 0 });
    try {
      const pdf = await loading.promise;
      const texts: string[] = [];
      for (let n = 1; n <= pdf.numPages; n++) {
        const page = await pdf.getPage(n);
        const { items } = await page.getTextContent();
        const text = items.map((i) => ('str' in i ? i.str + (i.hasEOL ? '\n' : '') : '')).join('');
        texts.push(text);
        page.cleanup();
      }
      return texts;
    } catch (error) {
      throw new SourceError(source, 'invalid', `Règlement écrit illisible : ${(error as Error).message}`);
    } finally {
      await loading.destroy();
    }
  }
}
