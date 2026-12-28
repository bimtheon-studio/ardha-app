// Faisabilité en ligne de commande (F-07) : saisir les hypothèses d'une étude et lire le bilan.
import { Command } from 'nest-commander';

import { FeasibilityInputsSchema } from '../contracts/index.ts';
import { balanceWarning, FEASIBILITY_DEFAULTS, feasibilityOf, type FeasibilityInputs } from '../domain/index.ts';
import { FeasibilityService } from '../studies/feasibility.service.ts';
import type { Actor } from '../studies/studies.service.ts';
import { JsonCommand, type JsonOption, print } from './geo.commands.ts';

const CLI: Actor = { userId: null, origin: 'cli' };
const euros = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} €`;
const m2 = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} m²`;

async function report(service: FeasibilityService, id: string, json: boolean | undefined): Promise<void> {
  const saved = await service.get(CLI, id);
  if (!saved.inputs) return print(json, saved, () => 'Faisabilité : aucune hypothèse saisie.');
  const { envelope, levels, floorArea, balance } = feasibilityOf(await service.parcels(CLI, id), saved.inputs);
  const result = { ...saved, result: { footprint: envelope.footprint, height: envelope.height, levels, floorArea, balance } };
  print(json, result, () =>
    [
      `Faisabilité${saved.stale ? ' (périmée : parcelles modifiées)' : ''}`,
      `  Emprise ${m2(envelope.footprint)}, hauteur ${envelope.height} m, ${levels} niveau(x), surface de plancher ${m2(floorArea)}`,
      `  Surface habitable ${m2(balance.habitableArea)}, ventes HT ${euros(balance.revenue)}`,
      `  Coûts ${euros(balance.costs.total)}, marge ${euros(balance.margin)}${balance.marginRate === null ? '' : ` (${Math.round(balance.marginRate * 100)} %)`}`,
      `  Prix de terrain maximal pour la marge visée : ${euros(balance.maxLandPrice)}`,
      ...[balanceWarning(balance)].flatMap((w) => (w ? [`  ${w}`] : [])),
    ].join('\n'),
  );
}

@Command({ name: 'feasibility:show', arguments: '<study>', description: 'Affiche le bilan de faisabilité d’une étude' })
export class FeasibilityShowCommand extends JsonCommand {
  constructor(private readonly feasibility: FeasibilityService) {
    super();
  }

  async run([id]: string[], options: JsonOption): Promise<void> {
    await report(this.feasibility, id!, options.json);
  }
}

@Command({ name: 'feasibility:set', arguments: '<study> <values...>', description: 'Saisit des hypothèses (`nom=valeur`, ex. maxHeight=12) ; les autres sont gardées' })
export class FeasibilitySetCommand extends JsonCommand {
  constructor(private readonly feasibility: FeasibilityService) {
    super();
  }

  async run([id, ...values]: string[], options: JsonOption): Promise<void> {
    const { inputs } = await this.feasibility.get(CLI, id!);
    const next: Record<string, unknown> = { ...FEASIBILITY_DEFAULTS, footprintRatio: null, maxDepth: null, streetEdges: null, ...inputs };
    for (const pair of values) {
      const [key, raw] = pair.split('=', 2);
      if (!(key! in FeasibilityInputsSchema.shape) || raw === undefined) throw new Error(`Hypothèse inconnue : ${pair}`);
      next[key!] = key === 'streetEdges' ? (raw ? raw.split(',').map(Number) : null) : raw === '' || raw === 'null' ? null : Number(raw);
    }
    const parsed = FeasibilityInputsSchema.safeParse(next);
    if (!parsed.success) throw new Error(parsed.error.issues.map((i) => `${i.path.join('.')} : ${i.message}`).join(' ; '));
    await this.feasibility.save(CLI, id!, parsed.data as FeasibilityInputs);
    await report(this.feasibility, id!, options.json);
  }
}

export const FEASIBILITY_COMMANDS = [FeasibilityShowCommand, FeasibilitySetCommand];
