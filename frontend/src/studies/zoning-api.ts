// Analyse d'urbanisme d'une étude (F-03), par TanStack Query : relue tant que le worker calcule.
import { type StudyZoning, zoningRoutes } from '@contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { callApi } from '@/api/client';

import { STUDY_KEYS } from './api';

export const zoningKey = (id: string) => ['studies', 'zoning', id] as const;

const running = (z: StudyZoning | undefined) => z?.status === 'queued' || z?.status === 'running';

export function useStudyZoning(id: string) {
  return useQuery({
    queryKey: zoningKey(id),
    queryFn: () => callApi(zoningRoutes.studyZoning, { params: { id } }),
    retry: false,
    refetchInterval: (q) => (running(q.state.data) ? 1_000 : false),
  });
}

export function useRequestZoning(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: { force?: boolean }) => callApi(zoningRoutes.studyZoningRequest, { params: { id }, body: { force: body.force ?? false } }),
    onSuccess: (z) => {
      client.setQueryData(zoningKey(id), z);
      void client.invalidateQueries({ queryKey: STUDY_KEYS.one(id) });
    },
  });
}
