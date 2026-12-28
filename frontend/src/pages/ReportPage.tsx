// Rapport d'une étude (F-08), à remettre au client : terrain, urbanisme, risques, prix, faisabilité,
// sources. La page s'imprime (« Enregistrer en PDF » du navigateur) ; la barre d'outils et la liste de
// ce qui manque restent à l'écran. Une donnée absente est écrite comme telle, jamais remplacée.
import type { ReportGap, ReportSection, StudyReport } from '@contracts';
import { FEASIBILITY_DEFAULTS, feasibilityOf, floodClassLabel, formatArea, RULE_THEME_LABELS, ZONE_FAMILY_LABELS } from '@domain';
import { ArrowLeft, LoaderCircle, Printer } from 'lucide-react';
import { type ReactNode, useEffect, useState } from 'react';
import { Link, useParams } from 'react-router';

import { EnvelopePlan, EnvelopeVolume } from '@/components/EnvelopeViews';
import { Loading } from '@/components/Loading';
import { ParcelPlan } from '@/components/ParcelPlan';
import { Button } from '@/components/ui/button';
import { useMe } from '@/auth/session';
import { formatDate } from '@/lib/dates';
import { analysesToRun, useCompleteReport, useStudyReport } from '@/studies/report-api';

const euros = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} €`;
const m2 = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} m²`;
const perM2 = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} €/m²`;
const percent = (share: number) => `${Math.round(share * 100)} %`;
const meters = (v: number) => `${v.toLocaleString('fr-FR')} m`;

const UNAVAILABLE = 'non disponible';
const PAGES: Record<ReportSection, string> = { urbanism: 'urbanism', risks: 'risks', market: 'market', feasibility: 'feasibility' };
const CATEGORY = { apartment: 'Appartements', house: 'Maisons', land: 'Terrains à bâtir' } as const;
const SEGMENT = { existing: 'ancien', new: 'neuf (VEFA)' } as const;

/** La donnée, ou le fait qu'elle manque. */
function known<T>(of: { status: 'ok'; data: T } | { status: 'unavailable'; error: string }, show: (data: T) => string): string {
  return of.status === 'ok' ? show(of.data) : UNAVAILABLE;
}

function Part({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section aria-label={title} className="space-y-3">
      <h2 className="eyebrow break-after-avoid border-b border-foreground pb-1 text-primary">{title}</h2>
      {children}
    </section>
  );
}

/** Ce qui manque à une section, écrit dans le document lui-même. */
function Missing({ gaps, section }: { gaps: ReportGap[]; section: ReportSection }) {
  const own = gaps.filter((g) => g.section === section);
  if (own.length === 0) return null;
  return (
    <ul role="note" aria-label="Données manquantes" className="break-inside-avoid border border-orange-300 bg-orange-50 px-3 py-2 text-sm text-orange-900">
      {own.map((g) => (
        <li key={g.text}>{g.text}</li>
      ))}
    </ul>
  );
}

function Rows({ rows }: { rows: [string, ReactNode][] }) {
  return (
    <dl className="grid break-inside-avoid grid-cols-[minmax(0,1fr)_minmax(0,2fr)] gap-x-4 gap-y-1 text-sm">
      {rows.map(([label, value]) => (
        <div key={label} className="contents">
          <dt className="text-muted-foreground">{label}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Land({ study }: { study: StudyReport['study'] }) {
  return (
    <Part title="Le terrain">
      <Rows
        rows={[
          ['Adresse', study.address?.label ?? 'aucune adresse rattachée'],
          ['Commune', `${study.communeName ?? study.communeCode} (${study.communeCode})`],
          ['Contenance cadastrale', formatArea(study.contenance)],
          ['Surface calculée', formatArea(study.area)],
        ]}
      />
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-muted-foreground">
          <tr>
            <th className="py-1 font-medium">Parcelle</th>
            <th className="py-1 font-medium">Identifiant</th>
            <th className="py-1 text-right font-medium">Contenance</th>
          </tr>
        </thead>
        <tbody>
          {study.parcels.map((p) => (
            <tr key={p.id} className="border-t">
              <td className="py-1">{p.label}</td>
              <td className="py-1 font-mono text-xs">{p.id}</td>
              <td className="py-1 text-right tabular-nums">{p.contenance === null ? '—' : formatArea(p.contenance)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <ParcelPlan parcels={study.parcels} />
    </Part>
  );
}

function Urbanism({ report }: { report: StudyReport }) {
  const r = report.zoning.result;
  return (
    <Part title="Urbanisme">
      <Missing gaps={report.gaps} section="urbanism" />
      {r?.communes
        .filter((c) => c.rnu.status === 'ok' && c.rnu.data)
        .map((c) => (
          <p key={c.code} className="text-sm">
            {c.name ?? c.code} n’a pas de document d’urbanisme local : le règlement national d’urbanisme s’applique.
          </p>
        ))}
      {r?.zones.map((z) => (
        <div key={z.key} className="space-y-1 text-sm">
          <p className="break-after-avoid font-semibold">
            Zone {z.label}
            {z.family && ` · ${ZONE_FAMILY_LABELS[z.family]}`} · {m2(z.areaM2)}
          </p>
          {z.longLabel && <p className="text-muted-foreground">{z.longLabel}</p>}
          {z.rules && z.rules.items.length > 0 && (
            <ul className="space-y-1">
              {z.rules.items.map((rule, i) => (
                <li key={i} className="break-inside-avoid">
                  <span className="font-medium">{RULE_THEME_LABELS[rule.theme]}</span>
                  {rule.value !== null && ` : ${rule.value.toLocaleString('fr-FR')} ${rule.unit ?? ''}`} (page {rule.page}, lue par IA, à vérifier)
                  <blockquote className="text-muted-foreground [overflow-wrap:anywhere]">« {rule.quote} »</blockquote>
                </li>
              ))}
            </ul>
          )}
          {(z.regulationUrl ?? z.documentPageUrl) && (
            <p>
              <a href={z.regulationUrl ?? z.documentPageUrl!} target="_blank" rel="noreferrer" className="text-primary underline">
                Règlement officiel
              </a>
              {z.approvedAt && `, document approuvé le ${z.approvedAt}`}
            </p>
          )}
        </div>
      ))}
      {r && (
        <Rows
          rows={(
            [
              ['Prescriptions du plan local', r.prescriptions],
              ['Servitudes d’utilité publique', r.servitudes],
            ] as const
          ).map(([label, list]) => [label, known(list, (items) => (items.length ? items.map((c) => c.label).join(' ; ') : 'aucune publiée (ce qui ne prouve pas qu’il n’en existe pas)'))])}
        />
      )}
    </Part>
  );
}

function Risks({ report }: { report: StudyReport }) {
  const r = report.risks.result;
  return (
    <Part title="Risques">
      <Missing gaps={report.gaps} section="risks" />
      {report.risks.axes && <Rows rows={report.risks.axes.map((a) => [a.label, a.detail ? `${a.state} · ${a.detail}` : a.state])} />}
      {r && (
        <>
          <table className="w-full break-inside-avoid text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">Parcelle</th>
                <th className="py-1 font-medium">Argiles</th>
                <th className="py-1 font-medium">Inondation</th>
                <th className="py-1 font-medium">Altitudes</th>
              </tr>
            </thead>
            <tbody>
              {r.parcels.map((p) => (
                <tr key={p.id} className="border-t align-top">
                  <td className="py-1">{p.label}</td>
                  <td className="py-1">{known(p.clay, (v) => v ?? 'hors zone')}</td>
                  <td className="py-1">{known(p.flood, (f) => (f.scenarios.length ? `aléa ${f.hazard} (${f.scenarios.map((s) => floodClassLabel(s)).join(', ')})` : 'hors zone'))}</td>
                  <td className="py-1">{known(p.elevation, (e) => (e ? `${meters(e.min)} à ${meters(e.max)}` : 'aucune'))}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <Rows
            rows={r.communes.map((c) => [
              `Plans de prévention, ${c.name ?? c.code}`,
              known(c.plans, (plans) => (plans.length ? plans.map((p) => p.label).join(' ; ') : 'aucun')),
            ])}
          />
        </>
      )}
    </Part>
  );
}

function Market({ report }: { report: StudyReport }) {
  const r = report.market.result;
  const dvf = r?.dvf.status === 'ok' ? r.dvf.data : null;
  return (
    <Part title="Prix du marché">
      <Missing gaps={report.gaps} section="market" />
      {r && dvf && (
        <>
          <p className="text-sm">
            Ventes enregistrées (DVF) dans un rayon de {meters(r.radiusM)}, médianes des 12 mois
            {dvf.horizon && ` jusqu’au ${dvf.horizon.split('-').reverse().join('/')}`}.
          </p>
          <table className="w-full break-inside-avoid text-sm">
            <thead className="text-left text-xs text-muted-foreground">
              <tr>
                <th className="py-1 font-medium">Bien</th>
                <th className="py-1 text-right font-medium">Médiane</th>
                <th className="py-1 text-right font-medium">Fourchette</th>
                <th className="py-1 text-right font-medium">Ventes</th>
              </tr>
            </thead>
            <tbody className="tabular-nums">
              {dvf.indicators
                .filter((i) => i.category !== 'land' || i.segment === 'existing')
                .map((i) => (
                  <tr key={`${i.category}-${i.segment}`} className="border-t">
                    <td className="py-1">
                      {CATEGORY[i.category]}
                      {i.category !== 'land' && `, ${SEGMENT[i.segment]}`}
                    </td>
                    {i.current ? (
                      <>
                        <td className="py-1 text-right font-medium">{perM2(i.current.median)}</td>
                        <td className="py-1 text-right">
                          {perM2(i.current.p25)} à {perM2(i.current.p75)}
                        </td>
                        <td className="py-1 text-right">
                          {i.current.count}
                          {i.lowSample && ' (peu)'}
                        </td>
                      </>
                    ) : (
                      <td colSpan={3} className="py-1 text-right text-muted-foreground">
                        aucune vente sur 12 mois
                      </td>
                    )}
                  </tr>
                ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">Fourchette : la moitié centrale des ventes. « Peu » : échantillon trop petit pour conclure.</p>
        </>
      )}
    </Part>
  );
}

function Feasibility({ report, money }: { report: StudyReport; money: boolean }) {
  const inputs = report.feasibility.inputs;
  if (!inputs) {
    return (
      <Part title="Faisabilité">
        <Missing gaps={report.gaps} section="feasibility" />
      </Part>
    );
  }
  const { envelope, levels, floorArea, balance } = feasibilityOf(
    report.study.parcels.map((p) => p.geometry),
    inputs,
  );
  return (
    <Part title="Faisabilité">
      <Rows
        rows={[
          ['Hauteur maximale retenue', meters(inputs.maxHeight)],
          ['Reculs : voie, côtés, fond', `${meters(inputs.setbackStreet)}, ${meters(inputs.setbackSide)}, ${meters(inputs.setbackRear)}`],
          ['Emprise au sol maximale', inputs.footprintRatio === null ? 'non limitée' : percent(inputs.footprintRatio)],
          ['Emprise constructible', m2(envelope.footprint)],
          ['Surface de plancher', `${m2(floorArea)} sur ${levels} niveau${levels > 1 ? 'x' : ''} de 3 m`],
          ['Surface habitable estimée', `${m2(balance.habitableArea)} (${percent(inputs.habitableRatio)} du plancher)`],
        ]}
      />
      <div className="grid break-inside-avoid gap-3 sm:grid-cols-2 print:grid-cols-2">
        <EnvelopePlan envelope={envelope} />
        <EnvelopeVolume envelope={envelope} />
      </div>
      {money && (
        <div className="break-inside-avoid space-y-2">
          <p className="text-lg font-semibold">Prix de terrain maximal : {euros(balance.maxLandPrice)}</p>
          <Rows
            rows={[
              ['Prix de vente retenu', `${perM2(inputs.salePriceInclVat)} habitable, TTC`],
              ['Construction', `${perM2(inputs.buildCostPerM2)} de plancher, HT`],
              ['Ventes HT', euros(balance.revenue)],
              ['Terrain au prix demandé, et frais', euros(balance.costs.land + balance.costs.acquisition)],
              ['Travaux et honoraires', euros(balance.costs.build + balance.costs.fees)],
              ['Commercialisation, financier, aléas, taxes et divers', euros(balance.costs.marketing + balance.costs.financing + balance.costs.other)],
              ['Marge au prix demandé', `${euros(balance.margin)}${balance.marginRate === null ? '' : ` (${percent(balance.marginRate)})`}`],
              ['Marge visée', percent(inputs.targetMarginRate ?? FEASIBILITY_DEFAULTS.targetMarginRate)],
            ]}
          />
        </div>
      )}
    </Part>
  );
}

function Sources({ report }: { report: StudyReport }) {
  const sources = [...report.zoning.sources, ...report.risks.sources, ...report.market.sources];
  const dated: [string, string | null][] = [
    ['urbanisme', report.zoning.result ? report.zoning.computedAt : null],
    ['risques', report.risks.result ? report.risks.computedAt : null],
    ['prix', report.market.result ? report.market.computedAt : null],
    ['faisabilité', report.feasibility.inputs ? report.feasibility.savedAt : null],
  ];
  const version = [...new Set(report.study.parcels.map((p) => p.version))].join(', ');
  return (
    <Part title="Sources et limites">
      <p className="text-xs text-muted-foreground">
        Cadastre, millésime {version}.
        {dated
          .filter((d): d is [string, string] => d[1] !== null)
          .map(([label, at]) => ` Données ${label} du ${formatDate(at)}.`)
          .join('')}
      </p>
      <ul className="text-xs text-muted-foreground">
        {sources.map((s) => (
          <li key={s.key}>
            {s.label} · {s.licence}
          </li>
        ))}
      </ul>
      <p className="text-xs text-muted-foreground">
        Étude indicative. Les prospects et le gabarit ne sont pas calculés. Elle ne remplace ni la lecture du règlement, ni un certificat d’urbanisme (Code de l’urbanisme, art. L. 410-1), ni un état des
        risques réglementaire.
      </p>
    </Part>
  );
}

export function ReportPage() {
  const id = useParams().id!;
  const report = useStudyReport(id);
  const complete = useCompleteReport(id);
  const me = useMe();
  const [money, setMoney] = useState(true);
  const name = report.data?.study.name;

  // Nom proposé par le navigateur pour le PDF.
  useEffect(() => {
    if (!name) return;
    const before = document.title;
    document.title = `Rapport - ${name}`;
    return () => {
      document.title = before;
    };
  }, [name]);

  if (report.isError) {
    return (
      <div className="mx-auto max-w-3xl space-y-3 px-4 py-12">
        <p role="alert">{report.error.message}</p>
        <Button variant="outline" asChild>
          <Link to="/">
            <ArrowLeft /> Mes études
          </Link>
        </Button>
      </div>
    );
  }
  if (!report.data) return <Loading />;
  const r = report.data;
  const computing = r.gaps.some((g) => g.kind === 'computing');
  const runnable = r.study.deletedAt === null && analysesToRun(r.gaps).size > 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-6 print:max-w-none print:p-0">
      <div className="space-y-4 print:hidden">
        <Link to={`/studies/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
          <ArrowLeft className="size-4" /> Retour à l’étude
        </Link>
        {r.gaps.length > 0 && (
          <section aria-label="Avant de remettre ce rapport" className="space-y-2 border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-orange-900">
            <p className="font-medium">Avant de remettre ce rapport : {r.gaps.length} point{r.gaps.length > 1 ? 's' : ''} à voir</p>
            <ul className="space-y-1">
              {r.gaps.map((g) => (
                <li key={g.text}>
                  <Link to={`/studies/${id}/${PAGES[g.section]}`} className="underline">
                    {g.text}
                  </Link>
                </li>
              ))}
            </ul>
            {runnable && (
              <Button size="sm" disabled={complete.isPending || computing} onClick={() => complete.mutate(r.gaps)}>
                Lancer les analyses incomplètes
              </Button>
            )}
            {complete.error && <p role="alert">{complete.error.message}</p>}
          </section>
        )}
        {computing && (
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle className="size-4 animate-spin" /> Calcul en cours…
          </p>
        )}
        <div className="flex flex-wrap items-center gap-4">
          <Button disabled={computing} onClick={() => window.print()}>
            <Printer /> Imprimer ou enregistrer en PDF
          </Button>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={money} onChange={(e) => setMoney(e.target.checked)} />
            Montrer le bilan financier
          </label>
        </div>
      </div>

      <article className="space-y-6">
        <header className="space-y-1">
          <p className="eyebrow text-primary">Rapport d’étude foncière</p>
          <h1 className="text-3xl break-words">{r.study.name}</h1>
          <p className="text-sm text-muted-foreground">
            Établi le {formatDate(new Date().toISOString())}
            {me.data && ` par ${me.data.name}`}
          </p>
        </header>
        <Land study={r.study} />
        <Urbanism report={r} />
        <Risks report={r} />
        <Market report={r} />
        <Feasibility report={r} money={money} />
        <Sources report={r} />
      </article>
    </div>
  );
}
