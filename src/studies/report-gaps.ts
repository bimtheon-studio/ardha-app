// Ce qui manque au rapport d'une étude (F-08) : une source muette, une analyse absente ou périmée se
// disent ; elles ne se remplacent jamais par une valeur.
import { constructibilityWarnings } from '../domain/index.ts';
import type { ReportGap, ReportSection, StudyFeasibility, StudyMarket, StudyRisks, StudyZoning } from '../contracts/index.ts';

type Analysis = Pick<StudyZoning | StudyRisks | StudyMarket, 'status' | 'stale'>;
type Known = { status: 'ok' | 'unavailable' } | undefined;

const NAMES: Record<Exclude<ReportSection, 'feasibility'>, string> = { urbanism: 'Urbanisme', risks: 'Risques', market: 'Prix du marché' };

function stateGap(section: Exclude<ReportSection, 'feasibility'>, a: Analysis): ReportGap | null {
  const gap = (kind: ReportGap['kind'], why: string): ReportGap => ({ section, kind, text: `${NAMES[section]} : ${why}.` });
  if (a.status === 'queued' || a.status === 'running') return gap('computing', 'calcul en cours');
  if (a.status === 'none') return gap('todo', 'analyse pas encore faite');
  if (a.status === 'failed') return gap('todo', 'la dernière analyse a échoué');
  if (a.stale) return gap('todo', 'les parcelles ou le rayon ont changé depuis l’analyse');
  return null;
}

/** Une ligne par donnée muette, avec les lieux concernés. */
function mute(section: ReportSection, entries: readonly [label: string, known: Known, place?: string][]): ReportGap[] {
  const places = new Map<string, Set<string>>();
  for (const [label, known, place] of entries) {
    if (known?.status !== 'unavailable') continue;
    const set = places.get(label) ?? new Set<string>();
    if (place) set.add(place);
    places.set(label, set);
  }
  return [...places].map(([label, set]) => ({ section, kind: 'retry' as const, text: `${label} : source sans réponse${set.size ? ` (${[...set].join(', ')})` : ''}.` }));
}

function zoningGaps(z: StudyZoning): ReportGap[] {
  const state = stateGap('urbanism', z);
  if (state) return [state];
  const r = z.result;
  if (!r) return [{ section: 'urbanism', kind: 'todo', text: 'Urbanisme : analyse à refaire.' }];
  const gaps = mute('urbanism', [
    ...r.parcels.map((p): [string, Known, string] => ['Zonage', p.zones, p.label]),
    ...r.communes.map((c): [string, Known, string] => ['Règlement national d’urbanisme', c.rnu, c.name ?? c.code]),
    ['Prescriptions du plan local', r.prescriptions],
    ['Servitudes d’utilité publique', r.servitudes],
    ['Documents d’urbanisme', r.documents],
  ]);
  const unread = r.zones.filter((zone) => !zone.rules?.items.length).map((zone) => zone.label);
  gaps.push(...constructibilityWarnings(r.zones, r.communes).map((text): ReportGap => ({ section: 'urbanism', kind: 'manual', text })));
  if (unread.length > 0) gaps.push({ section: 'urbanism', kind: 'manual', text: `Règles chiffrées non lues pour la zone ${unread.join(', ')} : à relever dans le règlement.` });
  return gaps;
}

function riskGaps(risks: StudyRisks): ReportGap[] {
  const state = stateGap('risks', risks);
  if (state) return [state];
  const r = risks.result;
  if (!r) return [{ section: 'risks', kind: 'todo', text: 'Risques : analyse à refaire.' }];
  const commune = r.communes.flatMap((c): [string, Known, string][] => {
    const at = c.name ?? c.code;
    return [
      ['Radon', c.radon, at],
      ['Sismicité', c.seismic, at],
      ['Risques recensés', c.hazards, at],
      ['Plans de prévention des risques', c.plans, at],
      ['Catastrophes naturelles', c.catnat, at],
    ];
  });
  const parcel = r.parcels.flatMap((p): [string, Known, string][] => [
    ['Argiles', p.clay, p.label],
    ['Inondation', p.flood, p.label],
    ['Altitudes', p.elevation, p.label],
  ]);
  return mute('risks', [...commune, ...parcel, ['Cavités souterraines', r.cavities], ['Installations classées', r.installations], ['Sols pollués', r.pollutedSites], ['Bornes incendie', r.hydrants]]);
}

function marketGaps(market: StudyMarket): ReportGap[] {
  const state = stateGap('market', market);
  if (state) return [state];
  const r = market.result;
  if (!r) return [{ section: 'market', kind: 'todo', text: 'Prix du marché : analyse à refaire.' }];
  const gaps = mute('market', [
    ['Ventes foncières (DVF)', r.dvf],
    ['Prix du neuf (ECLN)', r.newBuild],
    ['Logements autorisés (Sitadel)', r.permits],
    ['Indices INSEE', r.indices],
  ]);
  if (!r.covered) gaps.push({ section: 'market', kind: 'manual', text: 'Ventes foncières : DVF ne couvre pas ce département.' });
  if (market.newerData) gaps.push({ section: 'market', kind: 'retry', text: 'Ventes foncières : des données plus récentes sont disponibles.' });
  return gaps;
}

function feasibilityGaps(f: StudyFeasibility): ReportGap[] {
  if (!f.inputs) return [{ section: 'feasibility', kind: 'manual', text: 'Faisabilité : aucune hypothèse saisie.' }];
  if (f.stale) return [{ section: 'feasibility', kind: 'manual', text: 'Faisabilité : les parcelles ont changé, hypothèses à revoir et enregistrer.' }];
  return [];
}

export function reportGaps(input: { zoning: StudyZoning; risks: StudyRisks; market: StudyMarket; feasibility: StudyFeasibility }): ReportGap[] {
  return [...zoningGaps(input.zoning), ...riskGaps(input.risks), ...marketGaps(input.market), ...feasibilityGaps(input.feasibility)];
}
