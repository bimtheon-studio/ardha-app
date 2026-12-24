// Carte et parcellaire (F-01) : chercher une adresse, voir le cadastre, sélectionner des parcelles
// contiguës. Le panneau est à gauche sur ordinateur, sous la carte sur mobile (Q10).
// Deux usages : `/map`, une sélection libre (dans l'URL) dont on crée une étude ; `/studies/:id/map`,
// la sélection d'une étude, enregistrée à chaque clic (F-02, Q1 et Q8).
import type { Address } from '@contracts';
import { type Bbox, bboxOf, gridCells, unionBbox } from '@domain';
import { useQueryClient } from '@tanstack/react-query';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, FilePlus2, LoaderCircle } from 'lucide-react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router';

import { Loading } from '@/components/Loading';
import { Button } from '@/components/ui/button';
import { AddressSearch } from '@/map/AddressSearch';
import { useCommune, useLoadCadastre, useLocate, useMapLayers, useParcelsInCells } from '@/map/api';
import { BasemapSwitch } from '@/map/BasemapSwitch';
import { CommuneStatus } from '@/map/CommuneStatus';
import type { Target, Viewport } from '@/map/leaflet/MapView';
import { SelectionPanel } from '@/map/SelectionPanel';
import { useSelection } from '@/map/selection';
import { FRANCE, formatView, parseView } from '@/map/url-state';
import { useCreateStudy } from '@/studies/api';
import { useStudySelection } from '@/studies/selection';

const MapView = lazy(() => import('@/map/leaflet/MapView'));

/** Au-delà, la vue couvre trop de cases : on ne charge pas les parcelles (écran très large, dézoom). */
const MAX_CELLS = 16;
const MUTED_KEY = 'ardha.map.muted';

function readMuted(): boolean {
  try {
    return localStorage.getItem(MUTED_KEY) === '1';
  } catch {
    return false;
  }
}

export function MapPage() {
  const studyId = useParams().id ?? null;
  const layers = useMapLayers();
  const [params, setParams] = useSearchParams();
  const [initialView] = useState(() => parseView(params.get('at')) ?? FRANCE);
  const [viewport, setViewport] = useState<Viewport | null>(null);
  const [target, setTarget] = useState<Target | null>(null);
  const [address, setAddress] = useState<Address | null>(null);
  const [basemapId, setBasemapId] = useState<string | null>(null);
  const [muted, setMuted] = useState(readMuted);
  const client = useQueryClient();

  const minZoom = layers.data?.parcelsMinZoom ?? 16;
  const closeEnough = viewport !== null && viewport.zoom >= minZoom;
  const cells = useMemo<Bbox[]>(() => {
    if (!closeEnough) return [];
    const c = gridCells(viewport.bbox);
    return c.length <= MAX_CELLS ? c : [];
  }, [closeEnough, viewport]);

  const parcels = useParcelsInCells(cells);
  const free = useSelection(parcels.features);
  const ofStudy = useStudySelection(studyId);
  const sel = studyId ? ofStudy : free;
  const study = ofStudy.study.data;
  const selectedIds = useMemo(() => new Set(sel.ids), [sel.ids]);
  const create = useCreateStudy();
  const navigate = useNavigate();

  // Carte d'une étude ouverte sans position : cadrée sur ses parcelles, une fois.
  const [framed, setFramed] = useState(params.has('at'));
  if (study && !framed) {
    setFramed(true);
    // Une étude a toujours au moins une parcelle : l'emprise existe.
    setTarget({ key: -1, bounds: unionBbox(study.parcels.map((p) => bboxOf(p.geometry)))! });
  }

  // La commune au centre de la vue ; son cadastre se charge de lui-même s'il manque (Q3).
  const located = useLocate(closeEnough ? viewport.center : null);
  const communeCode = closeEnough ? (located.data?.code ?? null) : null;
  const commune = useCommune(communeCode);
  const load = useLoadCadastre();
  const requested = useRef(new Set<string>());
  useEffect(() => {
    const c = commune.data;
    if (c?.cadastre.status === 'missing' && !requested.current.has(c.code)) {
      requested.current.add(c.code);
      load.mutate(c.code);
    }
  }, [commune.data, load]);

  // Cadastre tout juste prêt : les cases déjà demandées (vides) se relisent.
  const status = commune.data?.cadastre.status;
  const previous = useRef(status);
  useEffect(() => {
    if (previous.current && previous.current !== 'ready' && status === 'ready') {
      void client.invalidateQueries({ queryKey: ['map', 'parcels', 'cell'] });
    }
    previous.current = status;
  }, [status, client]);

  const onViewport = useCallback(
    (v: Viewport) => {
      setViewport(v);
      setParams(
        (p) => {
          const copy = new URLSearchParams(p);
          copy.set('at', formatView({ lat: v.center.lat, lon: v.center.lon, zoom: v.zoom }));
          return copy;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  function chooseAddress(a: Address) {
    setAddress(a);
    setTarget({ key: Date.now(), view: { lat: a.lat, lon: a.lon, zoom: a.kind === 'municipality' ? 15 : 18 } });
    if (!requested.current.has(a.communeCode)) {
      requested.current.add(a.communeCode);
      load.mutate(a.communeCode);
    }
  }

  function recenter() {
    const bounds = unionBbox(sel.selection.map((p) => bboxOf(p.geometry)));
    if (bounds) setTarget({ key: -1, bounds });
  }

  function chooseMuted(m: boolean) {
    setMuted(m);
    try {
      localStorage.setItem(MUTED_KEY, m ? '1' : '0');
    } catch {
      // Préférence de confort : sans stockage, elle ne dure que la visite.
    }
  }

  const communeNames = useMemo(() => {
    const names = new Map<string, string>();
    if (commune.data?.name) names.set(commune.data.code, commune.data.name);
    if (address) names.set(address.communeCode, address.city);
    return names;
  }, [commune.data, address]);

  if (!layers.data) return <Loading />;
  const basemap = layers.data.basemaps.find((b) => b.id === (basemapId ?? layers.data.defaultBasemap)) ?? layers.data.basemaps[0]!;

  let hint: string | null = null;
  if (!viewport || viewport.zoom < minZoom) hint = 'Recherchez une adresse, ou zoomez pour afficher les parcelles.';
  else if (cells.length === 0) hint = 'Zone trop étendue : zoomez pour afficher les parcelles.';
  else if (parcels.failed) hint = 'Les parcelles n’ont pas pu être chargées.';
  else if (parcels.truncated) hint = 'Trop de parcelles ici : toutes ne sont pas affichées, zoomez.';

  return (
    <div className="flex h-[calc(100dvh-3.5rem)] flex-col md:flex-row">
      <aside className="order-2 max-h-[45dvh] space-y-6 overflow-y-auto border-t bg-card p-4 md:order-1 md:max-h-none md:w-[360px] md:shrink-0 md:border-t-0 md:border-r">
        {studyId ? (
          <div className="space-y-2">
            <Link to={`/studies/${studyId}`} className="inline-flex items-center gap-1 text-sm text-muted-foreground hover:text-foreground">
              <ArrowLeft className="size-4" /> Retour à l’étude
            </Link>
            <p className="eyebrow text-primary">Parcelles de l’étude</p>
            <h1 className="text-xl">{study?.name ?? 'Chargement…'}</h1>
            <p role="status" className="flex items-center gap-1 text-sm text-muted-foreground">
              {ofStudy.saving ? (
                <>
                  <LoaderCircle className="size-4 animate-spin" /> Enregistrement…
                </>
              ) : (
                <>
                  <Check className="size-4" /> Chaque clic est enregistré.
                </>
              )}
            </p>
          </div>
        ) : (
          <div className="space-y-1">
            <p className="eyebrow text-primary">Nouvelle étude</p>
            <h1 className="text-xl">Choisir le terrain</h1>
          </div>
        )}
        {!studyId && sel.selection.length === 0 && (
          <ol className="space-y-2 text-sm">
            {['Tapez l’adresse du terrain.', 'Cliquez dessus sur la carte (une ou plusieurs parcelles qui se touchent).', 'Créez l’étude.'].map((step, i) => (
              <li key={step} className="flex gap-3">
                <span className="flex size-6 shrink-0 items-center justify-center bg-primary text-xs font-bold text-primary-foreground">{i + 1}</span>
                {step}
              </li>
            ))}
          </ol>
        )}
        <AddressSearch onChoose={chooseAddress} />
        <CommuneStatus
          commune={commune.data}
          loading={closeEnough && (located.isFetching || commune.isFetching) && !commune.data}
          onRetry={() => communeCode && load.mutate(communeCode)}
        />
        <SelectionPanel
          selection={sel.selection}
          summary={sel.summary}
          pending={sel.pending}
          unknown={sel.unknown}
          refusal={sel.refusal}
          communeNames={communeNames}
          onRemove={sel.remove}
          {...(!studyId && { onClear: free.clear })}
          onRecenter={recenter}
          onDismissRefusal={sel.dismissRefusal}
        >
          {studyId ? (
            <Button asChild className="w-full">
              <Link to={`/studies/${studyId}`}>
                <Check /> Terminer
              </Link>
            </Button>
          ) : (
            // Sur téléphone, le bouton reste en vue au bas du panneau.
            <div className="space-y-2 max-md:sticky max-md:-bottom-4 max-md:bg-card max-md:py-2">
              <Button
                type="button"
                className="w-full"
                disabled={create.isPending || sel.summary.pieces > 1}
                onClick={() => create.mutate(free.ids, { onSuccess: (s) => void navigate(`/studies/${s.id}`) })}
              >
                <FilePlus2 /> {create.isPending ? 'Création…' : 'Créer l’étude'}
              </Button>
              {create.error && (
                <p role="alert" className="text-sm text-destructive">
                  {create.error.message}
                </p>
              )}
            </div>
          )}
        </SelectionPanel>
        <BasemapSwitch basemaps={layers.data.basemaps} value={basemap.id} muted={muted} onChange={setBasemapId} onMutedChange={chooseMuted} />
      </aside>
      <div className="relative order-1 min-h-[55dvh] flex-1 md:order-2">
        <Suspense fallback={<Loading />}>
          <MapView
            basemap={basemap}
            muted={muted}
            initialView={initialView}
            target={target}
            marker={address && { lat: address.lat, lon: address.lon, label: address.label }}
            parcels={parcels.features}
            showParcels={closeEnough}
            selected={selectedIds}
            onViewport={onViewport}
            onParcelClick={sel.click}
          />
        </Suspense>
        {hint && (
          <p role="status" className="pointer-events-none absolute top-3 left-1/2 z-[500] -translate-x-1/2 border bg-card/95 px-3 py-1.5 text-sm shadow-sm">
            {hint}
          </p>
        )}
      </div>
    </div>
  );
}
