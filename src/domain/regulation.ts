// Repérage, dans le règlement écrit d'un PLU, de la page où commence le chapitre d'une zone (lot L3).
// Déterministe : on lit les titres des pages de garde, on n'invente rien. Sans titre reconnu, pas de page.

export interface ZoneChapter {
  /** Code de la zone tel qu'écrit dans le règlement (« UA », « 1AU », « N »). */
  code: string;
  /** Page du PDF, à partir de 1. */
  page: number;
}

// « ZONE UM – DESTINATION DES CONSTRUCTIONS » : en capitales et suivi d'un tiret.
const DASHED = new RegExp(`(?:^|\\n)\\s*ZONE\\s+([0-9]?(?:AU|U|A|N)[A-Za-z0-9]{0,4})[ \\t]*[–—-]`, 'g');
const CODE = '([0-9]?(?:AU|U|A|N)[A-Za-z0-9]{0,4})';
// « 5.2. ZONE URBAINE DE CENTRALITÉS « UA » » : le code entre guillemets, après le mot « zone ».
const QUOTED = new RegExp(`(?:^|\\n)\\s*(?:[\\d.]+\\s*)?(?:[Rr][ÈèEe][Gg][Ll][Ee][Mm][Ee][Nn][Tt][^\\n]{0,40}?)?(?:ZONE|Zone)S?\\b[^«.]{0,90}«\\s*${CODE}\\s*»`, 'g');
// « 1.2 Dispositions applicables à la zone UE », ou « ZONE UA » (« 7. LA ZONE A ») seul sur sa ligne.
const PLAIN = new RegExp(`(?:^|\\n)\\s*(?:[\\d.]+\\s*)?(?:(?:CHAPITRE|Chapitre|TITRE|Titre)[^\\n]{0,20}?)?(?:(?:DISPOSITIONS|Dispositions)[^\\n]{0,40}?(?:ZONE|[Zz]one)|(?:LA[ \\t]+)?ZONE|Zone)\\s+${CODE}[ \\t]*(?=\\n|$)`, 'g');
// Titre courant « … (37) - Zone UA », et « Définition de la zone : la zone UM … » des fiches de zone.
const RUNNING = new RegExp(`[–—-][ \\t]*Zone[ \\t]+${CODE}[ \\t]*(?=\\n|$)`, 'g');
const DEFINITION = new RegExp(`Définition de la zone\\s*:\\s*la zone\\s+${CODE}\\b`, 'g');
/** Lignes lues en tête de page : un titre de chapitre y tient, même sur plusieurs lignes. */
const HEAD_LINES = 8;

/** Première page de garde de chaque zone. `pages` : le texte de chaque page, dans l'ordre. */
export function zoneChapters(pages: readonly string[]): ZoneChapter[] {
  const found = new Map<string, number>();
  pages.forEach((text, index) => {
    const lines = text.split('\n').filter((l) => l.trim() !== '').slice(0, HEAD_LINES);
    // Un sommaire aligne des points de suite : ce n'est pas le début d'un chapitre.
    if (lines.some((l) => /\.{5,}/.test(l))) return;
    const head = lines.join('\n');
    // Un titre coupé en deux lignes se lit d'un trait pour la forme à guillemets.
    const codes = new Set([...head.matchAll(PLAIN), ...head.matchAll(DASHED), ...head.matchAll(RUNNING), ...head.matchAll(DEFINITION), ...head.replace(/\n(?=[^\n]*»)/g, ' ').matchAll(QUOTED)].map((m) => m[1]!));
    // Plusieurs zones en tête d'une même page : une table des matières.
    if (codes.size !== 1) return;
    const [code] = codes;
    if (!found.has(code!)) found.set(code!, index + 1);
  });
  return [...found].map(([code, page]) => ({ code, page }));
}

/** Chapitre d'une zone du document graphique : « UAa » relève du chapitre « UA » s'il n'a pas le sien. */
export function chapterFor(label: string, chapters: readonly ZoneChapter[]): ZoneChapter | null {
  const matches = chapters.filter((c) => label === c.code || (label.startsWith(c.code) && c.code.length >= 2 && !/^[A-Z]/.test(label.slice(c.code.length))));
  return matches.sort((a, b) => b.code.length - a.code.length)[0] ?? null;
}
