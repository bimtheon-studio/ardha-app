// Rapport en ligne de commande (F-08) : ce qui manque d'abord, puis les analyses qui peuvent être remises.
import { writeFile } from 'node:fs/promises';

import { Command, CommandRunner, Option } from 'nest-commander';

import type { StudyReport } from '../contracts/index.ts';
import { balanceWarning, feasibilityOf } from '../domain/index.ts';
import { reportPdf } from '../exports/report-pdf.ts';
import { ReportService } from '../studies/report.service.ts';
import type { Actor } from '../studies/studies.service.ts';
import { JsonCommand, type JsonOption, print } from './geo.commands.ts';
import { describeMarket } from './market.commands.ts';
import { describeRisks } from './risk.commands.ts';
import { describeZoning } from './zoning.commands.ts';

const CLI: Actor = { userId: null, origin: 'cli' };
const euros = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} €`;

export function describeReport(r: StudyReport): string {
  const lines = [`Rapport : ${r.study.name}`, r.gaps.length === 0 ? 'Rien ne manque.' : `À compléter avant de le remettre (${r.gaps.length}) :`, ...r.gaps.map((g) => `  - ${g.text}`)];
  if (r.zoning.result) lines.push('', describeZoning(r.zoning));
  if (r.risks.result) lines.push('', describeRisks(r.risks));
  if (r.market.result) lines.push('', describeMarket(r.market));
  if (r.feasibility.inputs) {
    const { floorArea, balance } = feasibilityOf(
      r.study.parcels.map((p) => p.geometry),
      r.feasibility.inputs,
    );
    lines.push('', `Faisabilité : ${Math.round(floorArea).toLocaleString('fr-FR')} m² de plancher, prix de terrain maximal ${euros(balance.maxLandPrice)}`);
    const warning = balanceWarning(balance);
    if (warning) lines.push(warning);
  }
  return lines.join('\n');
}

@Command({ name: 'report:show', arguments: '<study>', description: 'Affiche le rapport d’une étude et ce qui lui manque' })
export class ReportShowCommand extends JsonCommand {
  constructor(private readonly report: ReportService) {
    super();
  }

  async run([id]: string[], options: JsonOption): Promise<void> {
    const report = await this.report.get(CLI, id!);
    print(options.json, report, () => describeReport(report));
  }
}

@Command({ name: 'report:pdf', arguments: '<study> <file>', description: 'Écrit le rapport d’une étude en PDF' })
export class ReportPdfCommand extends CommandRunner {
  constructor(private readonly report: ReportService) {
    super();
  }

  @Option({ flags: '--no-balance', description: 'Sans le bilan financier' })
  noBalance(): boolean {
    return false;
  }

  async run([id, file]: string[], options: { noBalance?: boolean; balance?: boolean }): Promise<void> {
    const pdf = await reportPdf(await this.report.get(CLI, id!), { author: null, balance: options.balance !== false && options.noBalance !== false, now: new Date() });
    await writeFile(file!, pdf);
    console.log(`PDF écrit : ${file} (${Math.round(pdf.length / 1024)} Ko)`);
  }
}

export const REPORT_COMMANDS = [ReportShowCommand, ReportPdfCommand];
