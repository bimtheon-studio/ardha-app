// Urbanisme d'une étude (F-03) : la zone de chaque parcelle, le règlement officiel, les prescriptions,
// les servitudes et les documents publiés sur le Géoportail de l'urbanisme. L'analyse se lance d'elle-même
// à la première ouverture. Une source muette est dite « indisponible » : elle ne vaut jamais « aucune règle ».
import type { ZoningConstraint, ZoningResult, ZoningZone } from '@contracts';
import { RULE_THEME_LABELS, ZONE_FAMILY_LABELS } from '@domain';
import { AlertTriangle, ArrowLeft, ExternalLink, LoaderCircle, RefreshCw } from 'lucide-react';
import { useEffect, useRef } from 'react';
import { Link, useParams } from 'react-router';

import { LiveProgress, Section, Value } from '@/components/AnalysisProgress';
import { Loading } from '@/components/Loading';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/dates';
import { useStudy } from '@/studies/api';
import { useRequestZoning, useStudyZoning } from '@/studies/zoning-api';

const percent = (share: number) => `${Math.round(share * 100)} %`;
const area = (m2: number) => `${Math.round(m2).toLocaleString('fr-FR')} m²`;

function Out({ href, children }: { href: string; children: string }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline-offset-2 hover:underline">
      {children} <ExternalLink className="size-3.5" aria-hidden />
    </a>
  );
}

function Rules({ rules }: { rules: NonNullable<ZoningZone['rules']> }) {
  return (
    <div className="space-y-1 text-sm" data-rules>
      <p className="font-medium">Règles lues par IA, à vérifier</p>
      {rules.items.length === 0 ? (
        <p className="text-muted-foreground">Aucune règle avec une citation exacte.</p>
      ) : (
        <ul className="divide-y border">
          {rules.items.map((r, i) => (
            <li key={i} className="space-y-0.5 px-2 py-1">
              <p>
                <span className="font-medium">{RULE_THEME_LABELS[r.theme]}</span>
                {r.value !== null && ` : ${r.value.toLocaleString('fr-FR')} ${r.unit ?? ''}`}
              </p>
              <blockquote className="[overflow-wrap:anywhere] text-muted-foreground">« {r.quote} »</blockquote>
              <Out href={`${rules.url}#page=${r.page}`}>{`Page ${r.page}`}</Out>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Zone({ zone, total }: { zone: ZoningZone; total: number }) {
  return (
    <li className="space-y-1 border p-3" data-zone={zone.label}>
      <p className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="text-lg font-semibold">Zone {zone.label}</span>
        <span className="text-sm text-muted-foreground tabular-nums">
          {area(zone.areaM2)}
          {total > 0 && ` · ${percent(zone.areaM2 / total)} du terrain`}
        </span>
      </p>
      {zone.family && <p className="text-sm">{ZONE_FAMILY_LABELS[zone.family]}</p>}
      {zone.longLabel && <p className="text-sm text-muted-foreground">{zone.longLabel}</p>}
      {zone.regulationChapter && (
        <p className="text-sm">
          <Out href={`${zone.regulationChapter.url}#page=${zone.regulationChapter.page}`}>{`Ouvrir le chapitre de la zone (page ${zone.regulationChapter.page})`}</Out>
        </p>
      )}
      {zone.rules && <Rules rules={zone.rules} />}
      {zone.regulationUrl ? (
        <p className="text-sm">
          <Out href={zone.regulationUrl}>Lire le règlement officiel</Out>
          {zone.approvedAt && <span className="text-muted-foreground"> · approuvé le {zone.approvedAt}</span>}
        </p>
      ) : zone.documentPageUrl ? (
        <p className="text-sm">
          <Out href={zone.documentPageUrl}>Ouvrir le document d’urbanisme</Out>
          <span className="block [overflow-wrap:anywhere] text-muted-foreground">
            {zone.regulationFile ? `Le règlement est le fichier ${zone.regulationFile}.` : 'Le règlement s’y trouve.'}
            {zone.approvedAt && ` Approuvé le ${zone.approvedAt}.`}
          </span>
        </p>
      ) : (
        <p className="text-sm text-muted-foreground">Le Géoportail de l’urbanisme ne publie pas de lien vers le règlement de cette zone.</p>
      )}
    </li>
  );
}

function Constraints({ list, result }: { list: ZoningConstraint[]; result: ZoningResult }) {
  if (list.length === 0) return <p className="text-sm text-muted-foreground">Rien de publié sur ces parcelles. Cela ne prouve pas qu’il n’en existe pas.</p>;
  const labelOf = new Map(result.parcels.map((p) => [p.id, p.label]));
  return (
    <ul className="divide-y border text-sm">
      {list.map((c) => (
        <li key={c.key} className="space-y-0.5 px-3 py-2">
          <p className="font-medium">
            {c.code && /^[A-Z]/.test(c.code) && <span className="mr-2 text-xs text-muted-foreground">{c.code}</span>}
            {c.label}
          </p>
          {c.text && <p className="text-muted-foreground">{c.text}</p>}
          <p className="text-xs text-muted-foreground">Parcelles : {c.parcelIds.map((p) => labelOf.get(p) ?? p).join(', ')}</p>
          {c.url && <Out href={c.url}>Voir le texte</Out>}
        </li>
      ))}
    </ul>
  );
}

function Result({ result }: { result: ZoningResult }) {
  const total = result.parcels.reduce((s, p) => s + p.areaM2, 0);
  const rnu = result.communes.filter((c) => c.rnu.status === 'ok' && c.rnu.data);
  const rnuUnknown = result.communes.filter((c) => c.rnu.status !== 'ok');
  const missing = result.parcels.filter((p) => p.zones.status !== 'ok');
  const unknown = missing.length === result.parcels.length;
  return (
    <>
      {rnu.map((c) => (
        <p key={c.code} role="note" className="border border-orange-300 bg-orange-50 px-3 py-2 text-sm text-orange-900">
          {c.name ?? c.code} n’a pas de document d’urbanisme local : le règlement national d’urbanisme (RNU, Code de l’urbanisme) s’applique.
        </p>
      ))}
      {rnuUnknown.map((c) => (
        <p key={c.code} role="note" className="border border-orange-300 bg-orange-50 px-3 py-2 text-sm text-orange-900">
          {c.name ?? c.code} : RNU indisponible (source muette), à vérifier.
        </p>
      ))}
      <Section title="Zones">
        {!unknown && missing.length > 0 && (
          <p role="alert" className="text-sm text-orange-900">
            Résultat partiel : pas de réponse pour {missing.map((p) => p.label).join(', ')}.
          </p>
        )}
        {unknown ? (
          <p className="text-sm text-muted-foreground">Indisponible (source muette) : à vérifier.</p>
        ) : result.zones.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Aucune zone publiée sur {missing.length > 0 ? 'les parcelles qui ont répondu' : 'ces parcelles'}. Vérifiez auprès de la mairie.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2">
            {result.zones.map((z) => (
              <Zone key={z.key} zone={z} total={total} />
            ))}
          </ul>
        )}
      </Section>
      {!unknown && result.parcels.length > 1 && (
        <Section title="Par parcelle">
          <ul className="divide-y border text-sm">
            {result.parcels.map((p) => (
              <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-3 px-3 py-2">
                <span className="font-medium">{p.label}</span>
                <span className="text-muted-foreground">
                  {p.zones.status !== 'ok'
                    ? 'indisponible'
                    : p.zones.data.length > 0
                      ? p.zones.data.map((s) => `${result.zones.find((z) => z.key === s.key)?.label ?? '?'} ${percent(s.share)}`).join(', ')
                      : 'aucune zone publiée'}
                </span>
              </li>
            ))}
          </ul>
        </Section>
      )}
      <Section title="Prescriptions du plan local">
        <Value of={result.prescriptions}>{(list) => <Constraints list={list} result={result} />}</Value>
      </Section>
      <Section title="Servitudes d’utilité publique">
        <Value of={result.servitudes}>{(list) => <Constraints list={list} result={result} />}</Value>
      </Section>
      <Section title="Documents">
        <Value of={result.documents}>
          {(docs) =>
            docs.length === 0 ? (
              <p className="text-sm text-muted-foreground">Aucun document publié sur le Géoportail de l’urbanisme.</p>
            ) : (
              <ul className="space-y-1 text-sm">
                {docs.map((d) => (
                  <li key={d.gpuDocId}>
                    <Out href={d.url}>{d.title ?? d.type ?? d.gpuDocId}</Out>
                  </li>
                ))}
              </ul>
            )
          }
        </Value>
      </Section>
    </>
  );
}

export function ZoningPage() {
  const id = useParams().id!;
  const study = useStudy(id);
  const zoning = useStudyZoning(id);
  const request = useRequestZoning(id);
  const asked = useRef(false);

  // Première ouverture : l'analyse se demande d'elle-même.
  const status = zoning.data?.status;
  const editable = study.data?.deletedAt === null;
  useEffect(() => {
    if (status === 'none' && editable && !asked.current) {
      asked.current = true;
      request.mutate({});
    }
  }, [status, editable, request]);

  if (study.isError || zoning.isError) {
    return (
      <div className="mx-auto max-w-3xl space-y-3 px-4 py-12">
        <h1 className="text-2xl">Étude introuvable</h1>
        <Button variant="outline" asChild>
          <Link to="/">
            <ArrowLeft /> Mes études
          </Link>
        </Button>
      </div>
    );
  }
  if (!study.data || !zoning.data) return <Loading />;
  const z = zoning.data;
  const busy = z.status === 'queued' || z.status === 'running' || request.isPending;

  return (
    <div className="mx-auto max-w-4xl space-y-6 px-4 py-6 md:px-6">
      <Link to={`/studies/${id}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> Retour à l’étude
      </Link>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="space-y-1">
          <p className="eyebrow text-primary">Urbanisme</p>
          <h1 className="text-2xl">{study.data.name}</h1>
          <p role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
            {busy ? (
              <>
                <LoaderCircle className="size-4 animate-spin" /> Analyse en cours…
              </>
            ) : z.computedAt ? (
              `Analyse du ${formatDate(z.computedAt)}`
            ) : (
              'Analyse pas encore faite'
            )}
          </p>
        </div>
        {editable && (
          <Button variant="outline" disabled={busy} onClick={() => request.mutate({ force: true })}>
            <RefreshCw /> Recalculer
          </Button>
        )}
      </div>

      {z.stale && !busy && (
        <div role="alert" className="flex flex-wrap items-center gap-3 border border-orange-300 bg-orange-50 px-4 py-3 text-sm text-orange-900">
          <AlertTriangle className="size-4" />
          <p className="flex-1">Les parcelles ont changé depuis cette analyse : elle ne vaut plus pour elles.</p>
          {editable && (
            <Button size="sm" onClick={() => request.mutate({})}>
              Recalculer
            </Button>
          )}
        </div>
      )}
      {busy && <LiveProgress steps={z.progress} />}
      {/* L'analyse est finie, mais une partie a manqué : sans ce mot, l'absence passerait pour une réponse. */}
      {z.status === 'ready' &&
        z.progress
          .filter((s) => s.state === 'unavailable' || s.state === 'partial')
          .map((s) => (
            <p key={s.key} className="text-sm text-orange-900" data-incomplete={s.key}>
              {s.label} : {s.detail}
            </p>
          ))}
      {(z.status === 'failed' || request.error) && (
        <p role="alert" className="text-sm text-destructive">
          {request.error?.message ?? z.error}
        </p>
      )}

      {z.result && <Result result={z.result} />}
      {!z.result && !busy && z.status !== 'failed' && <p className="text-sm text-muted-foreground">Aucune analyse pour l’instant.</p>}

      <Section title="Sources et limites">
        <ul className="space-y-1 text-xs text-muted-foreground">
          {z.sources.map((s) => (
            <li key={s.key}>
              <a href={s.url} target="_blank" rel="noreferrer" className="hover:underline">
                {s.label}
              </a>{' '}
              · {s.licence}
            </li>
          ))}
        </ul>
        <p className="text-xs text-muted-foreground">
          Information indicative. Elle ne remplace ni la lecture du règlement ni un certificat d’urbanisme (Code de l’urbanisme, art. L. 410-1), demandé en mairie.
        </p>
      </Section>
    </div>
  );
}
