import type { Queue } from 'bullmq';
import { describe, expect, it, vi } from 'vitest';

import { ANALYZE_ZONING_JOB, StudyJobs } from './studies.jobs.ts';

describe('jobs d’étude', () => {
  it('retire un job en échec avant de le redemander, et laisse les autres', async () => {
    const remove = vi.fn();
    const addBulk = vi.fn();
    const getJob = vi.fn().mockResolvedValueOnce({ isFailed: async () => true, remove }).mockResolvedValueOnce({ isFailed: async () => false, remove }).mockResolvedValue(undefined);
    const jobs = new StudyJobs({ getJob, addBulk } as unknown as Queue);
    for (let i = 0; i < 3; i++) await jobs.enqueue({ studyId: 's', parcelsKey: 'k' }, [ANALYZE_ZONING_JOB]);
    expect(remove).toHaveBeenCalledTimes(1);
    expect(addBulk).toHaveBeenCalledTimes(3);
  });
});
