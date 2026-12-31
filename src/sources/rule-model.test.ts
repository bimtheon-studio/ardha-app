import { describe, expect, it, vi } from 'vitest';

import { RuleModel } from './rule-model.ts';

// Réponses écrites à la main au format « chat completions » : aucun modèle réel n'a été appelé.
const answer = (content: string, status = 200) => vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content } }] }), { status }));
const model = (fetch: typeof globalThis.fetch) => new RuleModel({ baseUrl: 'http://llm.test/v1/', model: 'essai', apiKey: 'cle', fetch });

describe('modèle des règles', () => {
  it('est absent sans adresse ni nom', () => {
    expect(new RuleModel({ baseUrl: undefined, model: 'essai', apiKey: undefined }).name).toBeNull();
    expect(model(answer('{}')).name).toBe('essai');
  });

  it('lit les règles et écarte celles qui sont mal formées', async () => {
    const fetch = answer(JSON.stringify({ rules: [{ theme: 'inconnu', value: 'douze', unit: 'm', quote: 'Hauteur : 12 m' }, { theme: 'height' }] }));
    expect(await model(fetch).propose('UA', 'texte')).toEqual([{ theme: 'other', value: null, unit: 'm', quote: 'Hauteur : 12 m' }]);
    expect(fetch).toHaveBeenCalledWith('http://llm.test/v1/chat/completions', expect.objectContaining({ method: 'POST' }));
  });

  it('lit un nombre rendu en texte', async () => {
    const rules = ['3', '2,4', '1 200'].map((value) => ({ theme: 'height', value, unit: 'm', quote: `Hauteur : ${value} m` }));
    const read = await model(answer(JSON.stringify({ rules }))).propose('UA', 'texte');
    expect(read.map((r) => r.value)).toEqual([3, 2.4, 1200]);
  });

  it('dit la panne ou la réponse illisible', async () => {
    await expect(model(answer('{}', 500)).propose('UA', 't')).rejects.toThrow('HTTP 500');
    await expect(model(answer('pas du JSON')).propose('UA', 't')).rejects.toThrow('illisible');
    await expect(model(vi.fn(async () => Promise.reject(new Error('refusé')))).propose('UA', 't')).rejects.toThrow('refusé');
  });
});
