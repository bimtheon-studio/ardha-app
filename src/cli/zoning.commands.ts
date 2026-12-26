// Urbanisme en ligne de commande (F-03) : lancer et lire l'analyse d'une étude. `--inline` calcule dans
// la CLI.
import { Command, Option } from 'nest-commander';

import type { AnalysisStep, StudyZoning, ZoningConstraint } from '../contracts/index.ts';
import { RULE_THEME_LABELS, ZONE_FAMILY_LABELS } from '../domain/index.ts';
import { ZoningAnalyses } from '../ingestion/zoning-analyses.ts';
import type { Actor } from '../studies/studies.service.ts';
import { ZoningService } from '../studies/zoning.service.ts';
import { frenchDate, InlineCommand, type InlineOption, JsonCommand, type JsonOption, print } from './geo.commands.ts';
import { describeStep } from './risk.commands.ts';

const CLI: Actor = { userId: null, origin: 'cli' };
const STATUS = { none: 'jamais demandée', queued: 'en file', running: 'en cours', ready: 'prête', failed: 'en échec' } as const;

type Known<T> = { status: 'ok'; data: T } | { status: 'unavailable'; error: string };

function constraints(title: string, k: Known<ZoningConstraint[]>): string[] {
  if (k.status !== 'ok') return [`  ${title} : indisponible (${k.error})`];
  return [`  ${title} : ${k.data.length === 0 ? 'aucune publiée' : k.data.length}`, ...k.data.map((c) => `    ${c.code ? `[${c.code}] ` : ''}${c.label} (${c.parcelIds.length} parcelle(s))`)];
}

export function describeZoning(z: StudyZoning): string {
  const lines = [`Urbanisme : ${STATUS[z.status]}${z.stale ? ', périmée (parcelles modifiées)' : ''}${z.computedAt ? `, calculée le ${frenchDate(z.computedAt)}` : ''}`];
  if (z.error) lines.push(`  erreur : ${z.error}`);
  // Une analyse finie dont une étape a manqué le dit encore.
  if (z.progress.some((s) => z.status !== 'ready' || s.state === 'unavailable' || s.state === 'partial')) lines.push('  Déroulé :', ...z.progress.map(describeStep));
  const r = z.result;
  if (!r) return lines.join('\n');
  for (const c of r.communes) lines.push(`  ${c.name ?? c.code} : ${c.rnu.status !== 'ok' ? 'RNU inconnu' : c.rnu.data ? 'règlement national d’urbanisme (RNU)' : 'document d’urbanisme local'}`);
  for (const zone of r.zones) {
    lines.push(`  Zone ${zone.label}${zone.family ? ` (${ZONE_FAMILY_LABELS[zone.family].toLowerCase()})` : ''} : ${Math.round(zone.areaM2).toLocaleString('fr-FR')} m²${zone.approvedAt ? `, document du ${zone.approvedAt}` : ''}`);
    if (zone.regulationChapter) lines.push(`    chapitre de la zone : page ${zone.regulationChapter.page} de ${zone.regulationChapter.url}`);
    for (const rule of zone.rules?.items ?? []) lines.push(`    ${RULE_THEME_LABELS[rule.theme]}${rule.value === null ? '' : ` : ${rule.value} ${rule.unit ?? ''}`.trimEnd()} (p. ${rule.page}) « ${rule.quote} »`);
    if (zone.regulationUrl) lines.push(`    règlement : ${zone.regulationUrl}`);
    else if (zone.documentPageUrl) lines.push(`    règlement : ${zone.regulationFile ? `${zone.regulationFile}, ` : ''}sur ${zone.documentPageUrl}`);
  }
  for (const p of r.parcels) {
    const detail = p.zones.status !== 'ok' ? 'indisponible' : p.zones.data.length === 0 ? 'aucune zone publiée' : p.zones.data.map((s) => `${s.key.split('|').pop()} ${Math.round(s.share * 100)} %`).join(', ');
    lines.push(`  Parcelle ${p.label} : ${detail}`);
  }
  lines.push(...constraints('Prescriptions', r.prescriptions), ...constraints('Servitudes', r.servitudes));
  if (r.documents.status === 'ok') lines.push(...r.documents.data.map((d) => `  Document ${d.title ?? d.gpuDocId}${d.type ? ` (${d.type})` : ''} : ${d.url}`));
  else lines.push(`  Documents : indisponibles (${r.documents.error})`);
  return lines.join('\n');
}

@Command({ name: 'zoning:analyze', arguments: '<study>', description: 'Demande l’analyse d’urbanisme d’une étude (par le worker ; --inline sur place)' })
export class ZoningAnalyzeCommand extends InlineCommand {
  constructor(
    private readonly zoning: ZoningService,
    private readonly runner: ZoningAnalyses,
  ) {
    super();
  }

  @Option({ flags: '--force', description: 'Refait l’analyse même à jour' })
  parseForce(): boolean {
    return true;
  }

  async run([id]: string[], options: InlineOption & { force?: boolean }): Promise<void> {
    // --inline : sans job pour le worker (qui calculerait en même temps).
    let z = await this.zoning.request(CLI, id!, { force: options.force ?? options.inline ?? false }, { worker: !options.inline });
    if (options.inline) {
      const shown = new Set<string>();
      const live = (steps: AnalysisStep[]) => {
        for (const st of steps) {
          const mark = `${st.key}:${st.state}`;
          if (options.json || shown.has(mark) || st.state === 'pending') continue;
          shown.add(mark);
          console.log(describeStep(st));
        }
      };
      await this.runner.run({ studyId: id!, parcelsKey: await this.zoning.key(id!) }, true, live);
      z = await this.zoning.get(CLI, id!);
    }
    print(options.json, z, () => describeZoning(z));
  }
}

@Command({ name: 'zoning:show', arguments: '<study>', description: 'Affiche l’analyse d’urbanisme d’une étude' })
export class ZoningShowCommand extends JsonCommand {
  constructor(private readonly zoning: ZoningService) {
    super();
  }

  async run([id]: string[], options: JsonOption): Promise<void> {
    const z = await this.zoning.get(CLI, id!);
    print(options.json, z, () => describeZoning(z));
  }
}

export const ZONING_COMMANDS = [ZoningAnalyzeCommand, ZoningShowCommand];
