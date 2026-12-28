// Faisabilité d'une étude (F-07) : les règles et les prix saisis donnent le volume constructible, le
// bilan et le prix de terrain maximal. Aucune règle d'urbanisme ni aucun prix n'est supposé.
import { FeasibilityInputsSchema, type StudyFeasibility } from '@contracts';
import { balanceWarning, constructibilityWarnings, FEASIBILITY_DEFAULTS, type FeasibilityInputs, feasibilityOf, RULE_THEME_LABELS, type Surface } from '@domain';
import { ArrowLeft } from 'lucide-react';
import { type FormEvent, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router';

import { EnvelopePlan, EnvelopeVolume } from '@/components/EnvelopeViews';
import { Loading } from '@/components/Loading';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useStudy } from '@/studies/api';
import { useSaveFeasibility, useStudyFeasibility } from '@/studies/feasibility-api';
import { useStudyZoning } from '@/studies/zoning-api';

type Key = Exclude<keyof FeasibilityInputs, 'streetEdges'>;
interface Field {
  key: Key;
  label: string;
  /** Saisi en pour cent, enregistré de 0 à 1. */
  percent?: boolean;
  optional?: boolean;
}

const GROUPS: { title: string; fields: Field[] }[] = [
  {
    title: 'Règles d’urbanisme',
    fields: [
      { key: 'maxHeight', label: 'Hauteur maximale (m)' },
      { key: 'setbackStreet', label: 'Recul sur voie (m)' },
      { key: 'setbackSide', label: 'Recul sur les côtés (m)' },
      { key: 'setbackRear', label: 'Recul en fond de parcelle (m)' },
      { key: 'footprintRatio', label: 'Emprise au sol maximale (%)', percent: true, optional: true },
      { key: 'maxDepth', label: 'Bande constructible depuis la voie (m)', optional: true },
    ],
  },
  {
    title: 'Prix et coûts',
    fields: [
      { key: 'salePriceInclVat', label: 'Prix de vente TTC par m² habitable (€)' },
      { key: 'buildCostPerM2', label: 'Construction HT par m² de plancher (€)' },
      { key: 'landPrice', label: 'Prix du terrain demandé (€)' },
      { key: 'otherCosts', label: 'Taxes et frais divers (€)' },
    ],
  },
  {
    title: 'Hypothèses proposées, à ajuster',
    fields: [
      { key: 'habitableRatio', label: 'Surface habitable sur plancher (%)', percent: true },
      { key: 'targetMarginRate', label: 'Marge visée sur ventes HT (%)', percent: true },
      { key: 'salesVatRate', label: 'TVA sur les ventes (%)', percent: true },
      { key: 'feesRate', label: 'Honoraires sur travaux (%)', percent: true },
      { key: 'marketingRate', label: 'Commercialisation sur ventes (%)', percent: true },
      { key: 'financingRate', label: 'Financier et aléas (%)', percent: true },
      { key: 'acquisitionRate', label: 'Frais d’acquisition du terrain (%)', percent: true },
    ],
  },
];
const FIELDS = GROUPS.flatMap((g) => g.fields);
const shown = (value: number | null | undefined, percent?: boolean) => (value === null || value === undefined ? '' : String(percent ? Math.round(value * 10_000) / 100 : value));
const euros = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} €`;
const m2 = (v: number) => `${Math.round(v).toLocaleString('fr-FR')} m²`;

function parse(text: Record<string, string>, streetEdges: number[] | null) {
  const values = Object.fromEntries(
    FIELDS.map((f) => {
      const raw = (text[f.key] ?? '').trim().replace(',', '.');
      if (!raw) return [f.key, f.optional ? null : undefined];
      return [f.key, f.percent ? Number(raw) / 100 : Number(raw)];
    }),
  );
  return FeasibilityInputsSchema.safeParse({ ...values, streetEdges });
}

function Form({ id, saved, parcels }: { id: string; saved: StudyFeasibility; parcels: Surface[] }) {
  const save = useSaveFeasibility(id);
  const zoning = useStudyZoning(id);
  const initial = saved.inputs ?? FEASIBILITY_DEFAULTS;
  const [text, setText] = useState<Record<string, string>>(() => Object.fromEntries(FIELDS.map((f) => [f.key, shown((initial as Partial<FeasibilityInputs>)[f.key], f.percent)])));
  // Parcelles modifiées : les numéros de limites ne valent plus.
  const [street, setStreet] = useState<number[] | null>(saved.stale ? null : (saved.inputs?.streetEdges ?? null));
  const parsed = parse(text, street);
  const key = JSON.stringify(parsed.data ?? null);
  // Le calcul ne se refait que si les hypothèses changent.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const result = useMemo(() => (parsed.data ? feasibilityOf(parcels, parsed.data) : null), [key, parcels]);
  const rules = zoning.data?.result?.zones.flatMap((z) => (z.rules?.items ?? []).map((r) => ({ zone: z.label, url: z.rules!.url, ...r }))) ?? [];
  const warnings = zoning.data?.result ? constructibilityWarnings(zoning.data.result.zones, zoning.data.result.communes) : [];

  const toggle = (edge: number) => {
    const current = street ?? result!.envelope.streetEdges;
    const next = current.includes(edge) ? current.filter((e) => e !== edge) : [...current, edge];
    setStreet(next.length > 0 ? next : null);
  };
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (parsed.data) save.mutate(parsed.data);
  };

  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <form onSubmit={submit} className="space-y-4">
        {saved.stale && <p role="status" className="border p-2 text-sm">Les parcelles ont changé : vérifiez la voie et les règles, puis enregistrez.</p>}
        {rules.length > 0 && (
          <section className="space-y-1 border p-2 text-sm" aria-label="Règles lues dans le PLU">
            <p className="font-medium">Règles lues par IA dans le PLU, à vérifier avant de les saisir</p>
            {rules.map((r, i) => (
              <p key={i}>
                Zone {r.zone}, {RULE_THEME_LABELS[r.theme].toLowerCase()}
                {r.value !== null && ` : ${r.value.toLocaleString('fr-FR')} ${r.unit ?? ''}`}{' '}
                <a href={`${r.url}#page=${r.page}`} target="_blank" rel="noreferrer" className="text-primary underline">
                  page {r.page}
                </a>
              </p>
            ))}
          </section>
        )}
        {GROUPS.map((g) => (
          <fieldset key={g.title} className="space-y-2">
            <legend className="eyebrow text-primary">{g.title}</legend>
            {g.fields.map((f) => (
              <label key={f.key} className="grid grid-cols-[1fr_8rem] items-center gap-2 text-sm">
                <span>
                  {f.label}
                  {f.optional && <span className="text-muted-foreground"> · facultatif</span>}
                </span>
                <Input inputMode="decimal" value={text[f.key]} onChange={(e) => setText({ ...text, [f.key]: e.target.value })} />
              </label>
            ))}
          </fieldset>
        ))}
        <Button type="submit" disabled={!parsed.success || save.isPending}>
          Enregistrer
        </Button>
        {save.isError && <p role="alert" className="text-sm text-destructive">{save.error.message}</p>}
        {save.isSuccess && <p role="status" className="text-sm">Hypothèses enregistrées.</p>}
      </form>

      <div className="space-y-4">
        {warnings.map((w) => (
          <p key={w} role="alert" className="border p-2 text-sm text-orange-800">
            {w}
          </p>
        ))}
        {result ? (
          <>
            <section aria-label="Bilan" className="space-y-1 border p-3 text-sm">
              <p className="text-lg font-semibold">Prix de terrain maximal : {euros(result.balance.maxLandPrice)}</p>
              {balanceWarning(result.balance) && <p className="font-semibold">{balanceWarning(result.balance)}</p>}
              <p>
                Plancher {m2(result.floorArea)} ({result.levels} niveau{result.levels > 1 ? 'x' : ''} de 3 m), habitable {m2(result.balance.habitableArea)}
              </p>
              <p>Ventes HT {euros(result.balance.revenue)} · coûts {euros(result.balance.costs.total)}</p>
              <p>
                Marge au prix demandé : {euros(result.balance.margin)}
                {result.balance.marginRate !== null && ` (${Math.round(result.balance.marginRate * 100)} %)`}
              </p>
              <ul className="text-muted-foreground">
                <li>Terrain et frais : {euros(result.balance.costs.land + result.balance.costs.acquisition)}</li>
                <li>Travaux et honoraires : {euros(result.balance.costs.build + result.balance.costs.fees)}</li>
                <li>Commercialisation : {euros(result.balance.costs.marketing)}</li>
                <li>Financier, aléas, taxes et divers : {euros(result.balance.costs.financing + result.balance.costs.other)}</li>
              </ul>
            </section>
            <p className="text-sm">Cliquez les limites qui longent la voie (en gras). La zone colorée respecte les reculs.</p>
            <EnvelopePlan envelope={result.envelope} onToggle={toggle} />
            <EnvelopeVolume envelope={result.envelope} />
            {result.envelope.cappedByRatio && <p className="text-sm">L’emprise maximale limite le bâti à {m2(result.envelope.footprint)} dans la zone dessinée.</p>}
          </>
        ) : (
          <p className="border p-3 text-sm text-muted-foreground">Saisissez la hauteur, les reculs et les prix pour voir le volume et le bilan.</p>
        )}
        <p className="text-xs text-muted-foreground">Estimation d’étude : les prospects et le gabarit ne sont pas calculés. Elle ne remplace ni l’avis d’un architecte ni un certificat d’urbanisme.</p>
      </div>
    </div>
  );
}

export function FeasibilityPage() {
  const { id = '' } = useParams();
  const study = useStudy(id);
  const feasibility = useStudyFeasibility(id);
  const parcels = useMemo(() => study.data?.parcels.map((p) => p.geometry) ?? [], [study.data]);
  if (study.isPending || feasibility.isPending) return <Loading />;
  if (study.isError || feasibility.isError) return <p role="alert" className="p-4">{(study.error ?? feasibility.error)!.message}</p>;
  return (
    <main className="mx-auto max-w-5xl space-y-4 p-4">
      <Link to={`/studies/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" aria-hidden /> {study.data.name}
      </Link>
      <h1 className="text-2xl font-semibold">Faisabilité</h1>
      <Form id={id} saved={feasibility.data} parcels={parcels} />
    </main>
  );
}
