// Faisabilité d'une étude (F-07), par TanStack Query.
import { feasibilityRoutes, type StudyFeasibility } from '@contracts';
import type { FeasibilityInputs } from '@domain';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';

import { callApi } from '@/api/client';

import { STUDY_KEYS } from './api';

export const feasibilityKey = (id: string) => ['studies', 'feasibility', id] as const;

export function useStudyFeasibility(id: string) {
  return useQuery({ queryKey: feasibilityKey(id), queryFn: () => callApi(feasibilityRoutes.studyFeasibility, { params: { id } }), retry: false });
}

export function useSaveFeasibility(id: string) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (body: FeasibilityInputs) => callApi(feasibilityRoutes.studyFeasibilitySave, { params: { id }, body }),
    onSuccess: (f: StudyFeasibility) => {
      client.setQueryData(feasibilityKey(id), f);
      void client.invalidateQueries({ queryKey: STUDY_KEYS.one(id) });
    },
  });
}
