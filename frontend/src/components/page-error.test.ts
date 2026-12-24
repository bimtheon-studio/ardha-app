import { describe, expect, it } from 'vitest';

import { CallError } from '@/api/client';
import { mustShowError } from '@/components/PageError';

describe('mustShowError', () => {
  const error = (status: number) => Object.assign(Object.create(CallError.prototype) as CallError, { status });

  it('une étude purgée (404) efface aussi ce qui était déjà lu ; une panne le garde', () => {
    expect(mustShowError({ isError: true, error: error(404), data: {} })).toBe(true);
    expect(mustShowError({ isError: true, error: error(500), data: {} })).toBe(false);
    expect(mustShowError({ isError: true, error: error(500) })).toBe(true);
    expect(mustShowError({ isError: false, error: null })).toBe(false);
  });
});
