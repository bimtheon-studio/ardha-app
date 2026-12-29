// PDF du rapport d'étude (F-08), composé par le worker (et par la CLI) : même contenu que la page
// Rapport. Une donnée absente est écrite dans sa section, jamais remplacée.
import { createRequire } from 'node:module';

import PDFDocument from 'pdfkit';

import type { ReportGap, ReportSection, StudyReport } from '../contracts/index.ts';
import {
  bboxOf,
  type Envelope,
  FEASIBILITY_DEFAULTS,
  feasibilityOf,
  floodClassLabel,
  formatArea,
  type Point,
  polygonsOf,
  projector,
  RULE_THEME_LABELS,
  unionBbox,
  volumeView,
  ZONE_FAMILY_LABELS,
  balanceWarning,
  MIN_PERIOD_SALES,
} from '../domain/index.ts';

export interface ReportPdfOptions {
  /** Nom de la personne qui établit le rapport. */
  author: string | null;
  /** Montrer le bilan financier. */
  balance: boolean;
  now: Date;
}

const require = createRequire(import.meta.url);
const font = (weight: string) => require.resolve(`@expo-google-fonts/inter-tight/${weight}/InterTight_${weight}.ttf`);
const REGULAR = font('400Regular');
const BOLD = font('700Bold');

const INK = '#1c1a17';
const MUTED = '#6b665e';
const PRIMARY = '#0033a8';
const LINE = '#d9d5cc';
const WARN_BACK = '#fff4e5';
const WARN_INK = '#7c2d12';
const MARGIN = 40;
const WIDTH = 595.28 - 2 * MARGIN;
const BOTTOM = 841.89 - MARGIN - 14;

const number = (v: number) => Math.round(v).toLocaleString('fr-FR');
const euros = (v: number) => `${number(v)} €`;
const m2 = (v: number) => `${number(v)} m²`;
const perM2 = (v: number) => `${number(v)} €/m²`;
const percent = (share: number) => `${Math.round(share * 100)} %`;
const meters = (v: number) => `${v.toLocaleString('fr-FR')} m`;
const date = new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' });

const UNAVAILABLE = 'non disponible';
const CATEGORY = { apartment: 'Appartements', house: 'Maisons', land: 'Terrains à bâtir' } as const;
const SEGMENT = { existing: 'ancien', new: 'neuf (VEFA)' } as const;

/** La donnée, ou le fait qu'elle manque. */
function known<T>(of: { status: 'ok'; data: T } | { status: 'unavailable'; error: string }, show: (data: T) => string): string {
  return of.status === 'ok' ? show(of.data) : UNAVAILABLE;
}

/** Mise en page de haut en bas ; `y` est tenu ici, les sauts de page aussi. */
class Sheet {
  y = MARGIN;
  constructor(readonly doc: PDFKit.PDFDocument) {}

  /** Passe à la page suivante si `height` ne tient plus. */
  need(height: number): void {
    if (this.y + height <= BOTTOM) return;
    this.doc.addPage();
    this.y = MARGIN;
  }

  height(text: string, size: number, width: number, bold = false): number {
    return this.doc.font(bold ? BOLD : REGULAR).fontSize(size).heightOfString(text, { width });
  }

  write(text: string, x: number, width: number, options: { size?: number; bold?: boolean; color?: string; align?: 'left' | 'right'; link?: string } = {}): void {
    const { size = 9.5, bold = false, color = INK, align = 'left', link } = options;
    this.doc.font(bold ? BOLD : REGULAR).fontSize(size).fillColor(color);
    this.doc.text(text, x, this.y, { width, align, link: link ?? null, underline: link !== undefined });
  }

  paragraph(text: string, options: { size?: number; bold?: boolean; color?: string; indent?: number; link?: string; gap?: number } = {}): void {
    const { size = 9.5, bold = false, indent = 0, gap = 4 } = options;
    const height = this.height(text, size, WIDTH - indent, bold);
    this.need(height);
    const page = this.doc.bufferedPageRange().count;
    this.write(text, MARGIN + indent, WIDTH - indent, options);
    // Un paragraphe plus haut qu'une page passe à la suivante tout seul : on repart de son curseur.
    this.y = (this.doc.bufferedPageRange().count > page ? this.doc.y : this.y + height) + gap;
  }

  title(text: string): void {
    // Un titre ne reste jamais seul en bas de page.
    this.need(70);
    this.y += 10;
    this.write(text.toUpperCase(), MARGIN, WIDTH, { size: 10, bold: true, color: PRIMARY });
    this.y += 15;
    this.doc.moveTo(MARGIN, this.y).lineTo(MARGIN + WIDTH, this.y).lineWidth(0.8).strokeColor(INK).stroke();
    this.y += 8;
  }

  missing(gaps: ReportGap[], section: ReportSection): void {
    const text = gaps.filter((g) => g.section === section).map((g) => g.text).join('\n');
    if (!text) return;
    const height = this.height(text, 9, WIDTH - 16) + 12;
    this.need(height);
    this.doc.rect(MARGIN, this.y, WIDTH, height).fill(WARN_BACK);
    this.y += 6;
    this.write(text, MARGIN + 8, WIDTH - 16, { size: 9, color: WARN_INK });
    this.y += height;
  }

  /** Lignes d'un tableau ; la première colonne est grisée quand il n'a pas d'en-tête. */
  table(widths: number[], rows: string[][], options: { head?: string[]; right?: number[] } = {}): void {
    const columns = widths.map((w) => w * WIDTH);
    const row = (cells: string[], head: boolean, repeat: boolean) => {
      const size = head ? 8 : 9;
      const height = Math.max(...cells.map((c, i) => this.height(c, size, columns[i]! - 6, head))) + 5;
      if (this.y + height > BOTTOM) {
        this.need(height);
        if (repeat && options.head) row(options.head, true, false);
      }
      let x = MARGIN;
      cells.forEach((cell, i) => {
        const color = head || (!options.head && i === 0) ? MUTED : INK;
        this.write(cell, x, columns[i]! - 6, { size, bold: head, color, align: options.right?.includes(i) ? 'right' : 'left' });
        x += columns[i]!;
      });
      this.y += height;
      this.doc.moveTo(MARGIN, this.y - 3).lineTo(MARGIN + WIDTH, this.y - 3).lineWidth(0.4).strokeColor(LINE).stroke();
    };
    if (options.head) {
      this.need(36);
      row(options.head, true, false);
    }
    for (const cells of rows) row(cells, false, true);
    this.y += 4;
  }

  rows(rows: [string, string][]): void {
    this.table([0.34, 0.66], rows);
  }

  /**
   * Cadre un dessin (points en mètres, `y` vers le bas) dans un rectangle et rend le passage vers
   * la page.
   */
  fit(points: Point[], x: number, width: number, height: number): (p: Point) => [number, number] {
    this.doc.rect(x, this.y, width, height).lineWidth(0.5).strokeColor(LINE).stroke();
    const xs = points.map((p) => p[0]);
    const ys = points.map((p) => p[1]);
    const [left, top] = [Math.min(...xs), Math.min(...ys)];
    const [w, h] = [Math.max(...xs) - left, Math.max(...ys) - top];
    const scale = Math.min((width - 16) / (w || 1), (height - 16) / (h || 1));
    const [dx, dy] = [x + (width - w * scale) / 2, this.y + (height - h * scale) / 2];
    return ([px, py]) => [dx + (px - left) * scale, dy + (py - top) * scale];
  }

  polygon(points: [number, number][]): this {
    const [first, ...others] = points;
    this.doc.moveTo(...first!);
    for (const p of others) this.doc.lineTo(...p);
    this.doc.closePath();
    return this;
  }
}

function parcelPlan(sheet: Sheet, parcels: StudyReport['study']['parcels']): void {
  const box = unionBbox(parcels.map((p) => bboxOf(p.geometry)));
  if (!box) return;
  const project = projector(box[0], box[1]);
  const [width, height] = project([box[2], box[3]]);
  const drawn = parcels.map((p) => ({
    label: p.label,
    // Le nord en haut : l'axe vertical de la page descend.
    rings: polygonsOf(p.geometry).flatMap((polygon) => polygon.map((ring) => ring.map((q): Point => [project(q)[0], -project(q)[1]]))),
  }));
  sheet.need(190);
  const place = sheet.fit(drawn.flatMap((d) => d.rings.flat()), MARGIN, WIDTH, 170);
  for (const { label, rings } of drawn) {
    for (const ring of rings) sheet.polygon(ring.map(place));
    sheet.doc.lineWidth(1).fillColor(PRIMARY).fillOpacity(0.12).strokeColor(PRIMARY).fillAndStroke('even-odd').fillOpacity(1);
    const outer = rings[0]!;
    const [cx, cy] = place([outer.reduce((s, q) => s + q[0], 0) / outer.length, outer.reduce((s, q) => s + q[1], 0) / outer.length]);
    sheet.doc.font(REGULAR).fontSize(8).fillColor(INK).text(label, cx - 30, cy - 5, { width: 60, align: 'center', lineBreak: false });
  }
  sheet.y += 174;
  sheet.paragraph(`Plan indicatif tiré du cadastre, nord en haut : environ ${Math.round(width)} × ${Math.round(height)} m.`, { size: 8, color: MUTED });
}

/** Plan du terrain et volume constructible, côte à côte. */
function envelopeDrawings(sheet: Sheet, envelope: Envelope): void {
  const half = (WIDTH - 10) / 2;
  sheet.need(200);
  const flip = ([x, y]: Point): Point => [x, -y];
  const plan = sheet.fit(envelope.edges.flat().map(flip), MARGIN, half, 170);
  for (const [x, y, length] of envelope.runs) {
    const [a, b] = [plan([x, -y - envelope.cell]), plan([x + length, -y])];
    sheet.doc.rect(a[0], a[1], b[0] - a[0], b[1] - a[1]).fillColor(PRIMARY).fillOpacity(0.25).fill().fillOpacity(1);
  }
  envelope.edges.forEach((edge, i) => {
    const street = envelope.streetEdges.includes(i);
    sheet.doc.moveTo(...plan(flip(edge[0]))).lineTo(...plan(flip(edge[1]))).lineWidth(street ? 3 : 0.8).strokeColor(street ? PRIMARY : INK).stroke();
  });
  const view = volumeView(envelope, 35);
  const volume = sheet.fit([...view.ground.flat(), ...view.faces.flatMap((f) => f.points)], MARGIN + half + 10, half, 170);
  for (const [a, b] of view.ground) sheet.doc.moveTo(...volume(a)).lineTo(...volume(b)).lineWidth(0.8).strokeColor(INK).stroke();
  for (const face of view.faces) {
    const mix = (from: number) => Math.round(255 + (from - 255) * (face.strength / 100));
    const color: [number, number, number] = [mix(0), mix(51), mix(168)];
    // Un trait de la même teinte ferme les jointures entre faces voisines.
    sheet.polygon(face.points.map(volume)).doc.lineWidth(0.4).fillAndStroke(color, color);
  }
  sheet.y += 174;
  sheet.paragraph('À gauche, le terrain (la voie en trait épais) et la surface constructible ; à droite, le volume constructible.', { size: 8, color: MUTED });
}

function land(sheet: Sheet, study: StudyReport['study']): void {
  sheet.title('Le terrain');
  sheet.rows([
    ['Adresse', study.address?.label ?? 'aucune adresse rattachée'],
    ['Commune', `${study.communeName ?? study.communeCode} (${study.communeCode})`],
    ['Contenance cadastrale', formatArea(study.contenance)],
    ['Surface calculée', formatArea(study.area)],
  ]);
  sheet.table(
    [0.2, 0.55, 0.25],
    study.parcels.map((p) => [p.label, p.id, p.contenance === null ? '—' : formatArea(p.contenance)]),
    { head: ['Parcelle', 'Identifiant', 'Contenance'], right: [2] },
  );
  parcelPlan(sheet, study.parcels);
}

function urbanism(sheet: Sheet, report: StudyReport): void {
  const r = report.zoning.result;
  sheet.title('Urbanisme');
  sheet.missing(report.gaps, 'urbanism');
  if (!r) return;
  for (const c of r.communes) {
    if (c.rnu.status === 'ok' && c.rnu.data) sheet.paragraph(`${c.name ?? c.code} n’a pas de document d’urbanisme local : le règlement national d’urbanisme s’applique.`);
  }
  for (const z of r.zones) {
    sheet.need(50);
    sheet.paragraph(`Zone ${z.label}${z.family ? ` · ${ZONE_FAMILY_LABELS[z.family]}` : ''} · ${m2(z.areaM2)}`, { bold: true });
    if (z.longLabel) sheet.paragraph(z.longLabel, { color: MUTED });
    for (const rule of z.rules?.items ?? []) {
      sheet.need(36);
      const value = rule.value === null ? '' : ` : ${rule.value.toLocaleString('fr-FR')} ${rule.unit ?? ''}`;
      sheet.paragraph(`${RULE_THEME_LABELS[rule.theme]}${value} (page ${rule.page}, lue par IA, à vérifier)`, { gap: 1 });
      sheet.paragraph(`« ${rule.quote} »`, { color: MUTED, indent: 10 });
    }
    const url = z.regulationUrl ?? z.documentPageUrl;
    if (url) sheet.paragraph(`Règlement officiel${z.approvedAt ? `, document approuvé le ${z.approvedAt}` : ''}`, { color: PRIMARY, link: url });
  }
  sheet.rows(
    (
      [
        ['Prescriptions du plan local', r.prescriptions],
        ['Servitudes d’utilité publique', r.servitudes],
      ] as const
    ).map(([label, list]) => [label, known(list, (items) => (items.length ? items.map((c) => c.label).join(' ; ') : 'aucune publiée (ce qui ne prouve pas qu’il n’en existe pas)'))]),
  );
}

function risks(sheet: Sheet, report: StudyReport): void {
  const r = report.risks.result;
  sheet.title('Risques');
  sheet.missing(report.gaps, 'risks');
  if (report.risks.axes) sheet.rows(report.risks.axes.map((a) => [a.label, a.detail ? `${a.state} · ${a.detail}` : a.state]));
  if (!r) return;
  sheet.table(
    [0.16, 0.2, 0.4, 0.24],
    r.parcels.map((p) => [
      p.label,
      known(p.clay, (v) => v ?? 'hors zone'),
      known(p.flood, (f) => (f.scenarios.length ? `aléa ${f.hazard} (${f.scenarios.map((s) => floodClassLabel(s)).join(', ')})` : 'hors zone')),
      known(p.elevation, (e) => (e ? `${meters(e.min)} à ${meters(e.max)}` : 'aucune')),
    ]),
    { head: ['Parcelle', 'Argiles', 'Inondation', 'Altitudes'] },
  );
  sheet.rows(r.communes.map((c) => [`Plans de prévention, ${c.name ?? c.code}`, known(c.plans, (plans) => (plans.length ? plans.map((p) => p.label).join(' ; ') : 'aucun'))]));
}

function market(sheet: Sheet, report: StudyReport): void {
  const r = report.market.result;
  sheet.title('Prix du marché');
  sheet.missing(report.gaps, 'market');
  if (r?.dvf.status !== 'ok') return;
  const dvf = r.dvf.data;
  const until = dvf.horizon ? ` jusqu’au ${dvf.horizon.split('-').reverse().join('/')}` : '';
  sheet.paragraph(`Ventes enregistrées (DVF) dans un rayon de ${meters(r.radiusM)}, médianes des 12 mois${until}.`);
  sheet.table(
    [0.4, 0.2, 0.28, 0.12],
    dvf.indicators
      .filter((i) => i.category !== 'land' || i.segment === 'existing')
      .map((i) => [
        `${CATEGORY[i.category]}${i.category === 'land' ? '' : `, ${SEGMENT[i.segment]}`}`,
        ...(i.current ? [perM2(i.current.median), i.current.count < MIN_PERIOD_SALES ? '—' : `${perM2(i.current.p25)} à ${perM2(i.current.p75)}`, `${i.current.count}${i.lowSample ? ' (peu)' : ''}`] : ['aucune vente', '—', '0']),
      ]),
    { head: ['Bien', 'Médiane', 'Fourchette', 'Ventes'], right: [1, 2, 3] },
  );
  sheet.paragraph('Fourchette : la moitié centrale des ventes. « Peu » : échantillon trop petit pour conclure.', { size: 8, color: MUTED });
}

function feasibility(sheet: Sheet, report: StudyReport, showBalance: boolean): void {
  sheet.title('Faisabilité');
  sheet.missing(report.gaps, 'feasibility');
  const inputs = report.feasibility.inputs;
  if (!inputs) return;
  const { envelope, levels, floorArea, balance } = feasibilityOf(
    report.study.parcels.map((p) => p.geometry),
    inputs,
  );
  sheet.rows([
    ['Hauteur maximale retenue', meters(inputs.maxHeight)],
    ['Reculs : voie, côtés, fond', `${meters(inputs.setbackStreet)}, ${meters(inputs.setbackSide)}, ${meters(inputs.setbackRear)}`],
    ['Emprise au sol maximale', inputs.footprintRatio === null ? 'non limitée' : percent(inputs.footprintRatio)],
    ['Emprise constructible', m2(envelope.footprint)],
    ['Surface de plancher', `${m2(floorArea)} sur ${levels} niveau${levels > 1 ? 'x' : ''} de 3 m`],
    ['Surface habitable estimée', `${m2(balance.habitableArea)} (${percent(inputs.habitableRatio)} du plancher)`],
  ]);
  envelopeDrawings(sheet, envelope);
  if (!showBalance) return;
  sheet.need(170);
  sheet.paragraph(`Prix de terrain maximal : ${euros(balance.maxLandPrice)}`, { size: 13, bold: true, gap: 6 });
  const warning = balanceWarning(balance);
  if (warning) sheet.paragraph(warning, { bold: true });
  sheet.rows([
    ['Prix de vente retenu', `${perM2(inputs.salePriceInclVat)} habitable, TTC`],
    ['Construction', `${perM2(inputs.buildCostPerM2)} de plancher, HT`],
    ['Ventes HT', euros(balance.revenue)],
    ['Terrain au prix demandé, et frais', euros(balance.costs.land + balance.costs.acquisition)],
    ['Travaux et honoraires', euros(balance.costs.build + balance.costs.fees)],
    ['Commercialisation, financier, aléas, taxes et divers', euros(balance.costs.marketing + balance.costs.financing + balance.costs.other)],
    ['Marge au prix demandé', `${euros(balance.margin)}${balance.marginRate === null ? '' : ` (${percent(balance.marginRate)})`}`],
    ['Marge visée', percent(inputs.targetMarginRate ?? FEASIBILITY_DEFAULTS.targetMarginRate)],
  ]);
}

function sources(sheet: Sheet, report: StudyReport): void {
  const dated: [string, string | null][] = [
    ['urbanisme', report.zoning.result ? report.zoning.computedAt : null],
    ['risques', report.risks.result ? report.risks.computedAt : null],
    ['prix', report.market.result ? report.market.computedAt : null],
    ['faisabilité', report.feasibility.inputs ? report.feasibility.savedAt : null],
  ];
  const version = [...new Set(report.study.parcels.map((p) => p.version))].join(', ');
  const small = { size: 8, color: MUTED };
  sheet.title('Sources et limites');
  const dates = dated
    .filter((d): d is [string, string] => d[1] !== null)
    .map(([label, at]) => ` Données ${label} du ${date.format(new Date(at))}.`)
    .join('');
  sheet.paragraph(`Cadastre, millésime ${version}.${dates}`, small);
  for (const s of [...report.zoning.sources, ...report.risks.sources, ...report.market.sources]) sheet.paragraph(`${s.label} · ${s.licence}`, { ...small, gap: 1 });
  sheet.paragraph(
    'Étude indicative. Les prospects et le gabarit ne sont pas calculés. Elle ne remplace ni la lecture du règlement, ni un certificat d’urbanisme (Code de l’urbanisme, art. L. 410-1), ni un état des risques réglementaire.',
    small,
  );
}

export function reportPdf(report: StudyReport, options: ReportPdfOptions): Promise<Buffer> {
  const doc = new PDFDocument({
    size: 'A4',
    margin: 0,
    bufferPages: true,
    info: { Title: `Rapport - ${report.study.name}`, ...(options.author && { Author: options.author }), CreationDate: options.now },
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (c: Buffer) => chunks.push(c));
    doc.on('end', () => resolve(Buffer.concat(chunks)));
    doc.on('error', reject);
  });
  const sheet = new Sheet(doc);
  sheet.paragraph('RAPPORT D’ÉTUDE FONCIÈRE', { size: 10, bold: true, color: PRIMARY });
  sheet.paragraph(report.study.name, { size: 22, bold: true });
  sheet.paragraph(`Établi le ${date.format(options.now)}${options.author ? ` par ${options.author}` : ''}`, { color: MUTED });
  land(sheet, report.study);
  urbanism(sheet, report);
  risks(sheet, report);
  market(sheet, report);
  feasibility(sheet, report, options.balance);
  sources(sheet, report);

  const { count } = doc.bufferedPageRange();
  for (let i = 0; i < count; i++) {
    doc.switchToPage(i);
    doc.font(REGULAR).fontSize(7).fillColor(MUTED).text(`Page ${i + 1} sur ${count}`, MARGIN, 841.89 - MARGIN + 6, { width: WIDTH, align: 'right', lineBreak: false });
  }
  doc.end();
  return done;
}

/** Nom proposé pour le fichier : le nom de l'étude, sans les caractères interdits. */
export function reportFileName(name: string): string {
  return `Rapport - ${name.replace(/[\\/:*?"<>|\p{Cc}]+/gu, ' ').trim()}.pdf`;
}
