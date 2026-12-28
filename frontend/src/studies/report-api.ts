// Rapport d'une étude (F-08), par TanStack Query : relu tant qu'une analyse se calcule.
import { marketRoutes, reportRoutes, type ReportSection, riskRoutes, zoningRoutes, type ReportGap, urlOf } from '@contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { callApi } from '@/api/client';

export const reportKey = (id: string) => ['studies', 'report', id] as const;

export function useStudyReport(id: string) {
  return useQuery({
    queryKey: reportKey(id),
    queryFn: () => callApi(reportRoutes.studyReport, { params: { id } }),
    retry: false,
    // Toujours relu à l'ouverture : on ne remet pas un rapport tiré du cache.
    staleTime: 0,
    refetchInterval: (q) => (q.state.data?.gaps.some((g) => g.kind === 'computing') ? 1_000 : false),
  });
}

/** Sections dont une analyse peut être lancée ou relancée ; `true` : relance forcée. */
export function analysesToRun(gaps: readonly ReportGap[]): Map<Exclude<ReportSection, 'feasibility'>, boolean> {
  const wanted = new Map<Exclude<ReportSection, 'feasibility'>, boolean>();
  for (const g of gaps) {
    if (g.section === 'feasibility' || (g.kind !== 'todo' && g.kind !== 'retry')) continue;
    wanted.set(g.section, (wanted.get(g.section) ?? false) || g.kind === 'retry');
  }
  return wanted;
}

export function useCompleteReport(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: async (gaps: readonly ReportGap[]) => {
      const params = { id };
      await Promise.all(
        [...analysesToRun(gaps)].map(([section, force]) => {
          if (section === 'urbanism') return callApi(zoningRoutes.studyZoningRequest, { params, body: { force } });
          if (section === 'risks') return callApi(riskRoutes.studyRisksRequest, { params, body: { force } });
          return callApi(marketRoutes.studyMarketRequest, { params, body: { force } });
        }),
      );
    },
    // Les pages des analyses et les étapes de l'étude relisent elles aussi.
    onSettled: () => client.invalidateQueries({ queryKey: ['studies'] }),
  });
}

/** Le serveur écrit `filename*=` pour un nom accentué, `filename="…"` sinon. */
function fileNameOf(header: string | null): string {
  const encoded = /filename\*=UTF-8''([^;]+)/i.exec(header ?? '')?.[1];
  if (encoded) return decodeURIComponent(encoded);
  return /filename="([^"]+)"/i.exec(header ?? '')?.[1] ?? 'Rapport.pdf';
}

/** Fait fabriquer le PDF, puis l'enregistre sous le nom donné par le serveur. */
export function useDownloadReport(id: string) {
  return useMutation({
    mutationFn: async (balance: boolean) => {
      const response = await fetch(urlOf(reportRoutes.studyReportPdf, { id }, { balance: balance ? '1' : '0' }), { credentials: 'same-origin' });
      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { message?: string } | null;
        throw new Error(body?.message ?? 'Le PDF n’a pas pu être téléchargé.');
      }
      const name = fileNameOf(response.headers.get('Content-Disposition'));
      const link = document.createElement('a');
      link.href = URL.createObjectURL(await response.blob());
      link.download = name;
      link.click();
      URL.revokeObjectURL(link.href);
    },
  });
}
