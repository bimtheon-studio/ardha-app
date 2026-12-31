// Règles d'une zone proposées par un modèle de langage (F-03) : on ne garde que celles dont la citation
// figure mot pour mot dans le règlement, et dont la valeur est dans la citation. La vérification est
// faite ici, par du code, jamais par le modèle. Reprise de `citation-verification.ts` de l'ancien code.

export const RULE_THEMES = ['height', 'footprint', 'setback_road', 'setback_boundary', 'parking', 'green_space', 'land_use', 'other'] as const;
export type RuleTheme = (typeof RULE_THEMES)[number];

export const RULE_THEME_LABELS: Record<RuleTheme, string> = {
  height: 'Hauteur',
  footprint: 'Emprise au sol',
  setback_road: 'Recul sur voie',
  setback_boundary: 'Recul sur limites séparatives',
  parking: 'Stationnement',
  green_space: 'Espaces verts',
  land_use: 'Destinations',
  other: 'Autre',
};

export interface ProposedRule {
  theme: RuleTheme;
  value: number | null;
  unit: string | null;
  quote: string;
}

export type VerifiedRule = ProposedRule & { page: number };

export interface PageText {
  /** Page du PDF, à partir de 1. */
  page: number;
  text: string;
}

/** Une citation plus courte ne prouve rien. */
const MIN_QUOTE = 20;
/** Au-delà, la suite d'un chapitre n'est pas lue : l'étape le dit. */
export const MAX_CHAPTER_PAGES = 30;

/** Mise en forme seule tolérée (casse, accents, apostrophes, tirets, espaces) : les mots ne changent pas. */
export const normalizeText = (s: string): string =>
  s
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—−]/g, '-')
    .replace(/\s+/g, ' ')
    .trim();

// Unités admises par thème. Un nombre sans unité reconnue n'est pas une règle chiffrée (« 5 abris »,
// « 2 annexes ») : la citation reste, la valeur est retirée.
const UNITS: Record<RuleTheme, readonly string[]> = {
  height: ['m', 'niveau'],
  footprint: ['m²', '%'],
  setback_road: ['m'],
  setback_boundary: ['m'],
  parking: ['place'],
  green_space: ['%', 'm²'],
  land_use: ['m', 'm²', '%', 'niveau', 'place'],
  other: ['m', 'm²', '%', 'niveau', 'place'],
};
const unitOf = (unit: string | null): string =>
  (unit ?? '').trim().toLowerCase().replace(/^metres?$|^mètres?$/, 'm').replace(/^m2$/, 'm²').replace(/^niveaux$/, 'niveau').replace(/^places$/, 'place');

/** Corrige ce que le modèle range mal : la hauteur d'une clôture n'est pas celle d'un bâtiment, une distance entre bâtiments n'est pas un recul. */
function classify(rule: ProposedRule): ProposedRule {
  const quote = normalizeText(rule.quote);
  let { theme } = rule;
  if (theme === 'height' && /cloture|portail|plaques beton/.test(quote)) theme = 'other';
  if (rule.value !== null && theme === 'setback_boundary' && !quote.includes('limite')) theme = 'other';
  if (rule.value !== null && theme === 'setback_road' && !/voie|alignement|emprises? publiques?|route/.test(quote)) theme = 'other';
  const unit = unitOf(rule.unit);
  const measured = rule.value !== null && UNITS[theme].includes(unit);
  return { theme, value: measured ? rule.value : null, unit: measured ? unit : null, quote: rule.quote };
}

// Ligne d'un tableau de secteurs : « Al 5 niveaux… », « Aa, Aep et Al 2 000 m² », « Aenr et Agi Non réglementée ».
const SECTOR_ROW = /^\s*((?:[ANU][a-z]{1,3})(?:(?:,\s*(?:et\s+)?|\s+et\s+)[ANU][a-z]{1,3})*)\s+(?=\d+(?:[.,]\d+)?\s|Non\s)/;

/** Secteurs auxquels la citation limite la règle, ou `null`. */
export const ruleSector = (quote: string): string | null => SECTOR_ROW.exec(quote)?.[1] ?? null;

/** Thème affiché, avec le secteur quand la règle ne vaut pas pour toute la zone. */
export function ruleLabel(rule: Pick<ProposedRule, 'theme' | 'quote'>): string {
  const sector = ruleSector(rule.quote);
  return `${RULE_THEME_LABELS[rule.theme]}${sector ? ` (secteur ${sector} seulement)` : ''}`;
}

/** « 5 niveaux », « 2,4 m », ou une chaîne vide. */
export function ruleValue(rule: Pick<ProposedRule, 'value' | 'unit'>): string {
  if (rule.value === null) return '';
  const plural: Record<string, string> = { niveau: 'niveaux', place: 'places' };
  const unit = (rule.value >= 2 && plural[rule.unit ?? '']) || (rule.unit ?? '');
  return `${rule.value.toLocaleString('fr-FR')} ${unit}`.trim();
}

// « 1 200 » est un seul nombre (milliers séparés par une espace) : « 200 » n'y figure pas.
const numbers = (s: string) => (s.match(/(?:\d{1,3}(?: \d{3})+(?!\d)|\d+)(?:[.,]\d+)?/g) ?? []).map((n) => Number(n.replaceAll(' ', '').replace(',', '.')));

export function verifyRules(proposed: readonly ProposedRule[], pages: readonly PageText[]): { rules: VerifiedRule[]; rejected: number } {
  const normalized = pages.map((p) => ({ page: p.page, text: normalizeText(p.text) }));
  const whole = normalized.map((p) => p.text).join(' ');
  const rules: VerifiedRule[] = [];
  let rejected = 0;
  for (const rule of proposed) {
    const quote = normalizeText(rule.quote);
    const at = quote.length >= MIN_QUOTE ? whole.indexOf(quote) : -1;
    if (at < 0 || (rule.value !== null && !numbers(quote).includes(rule.value))) {
      rejected += 1;
      continue;
    }
    // La page où commence la citation.
    let end = 0;
    const page = normalized.find((p) => (end += p.text.length + 1) > at)!.page;
    rules.push({ ...classify(rule), page });
  }
  return { rules, rejected };
}

/**
 * Pages d'un chapitre (de `start` au chapitre suivant, exclu), groupées en morceaux de taille
 * raisonnable pour le modèle. Une page n'est jamais coupée.
 */
export function chapterChunks(pages: readonly string[], start: number, next: number | null, limits: { maxChars?: number; maxPages?: number } = {}): { pages: PageText[] }[] {
  const { maxChars = 8000, maxPages = MAX_CHAPTER_PAGES } = limits;
  const end = Math.min(next ?? Infinity, start + maxPages, pages.length + 1);
  const chunks: { pages: PageText[] }[] = [];
  let size = Infinity;
  for (let page = start; page < end; page++) {
    const text = pages[page - 1]!;
    if (size + text.length > maxChars) {
      chunks.push({ pages: [] });
      size = 0;
    }
    chunks.at(-1)!.pages.push({ page, text });
    size += text.length;
  }
  return chunks;
}
