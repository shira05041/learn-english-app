import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadMissions } from '../../scripts/loadMissions';
import worker, { type Env } from '../../server/token-worker/index';
import type { Attempt } from '../../src/core/missionRunner';
import { readAlternatives } from '../../src/speech/azureRecognizer';
import { summarize, type AttemptRecord } from '../../src/storage/attemptLog';
import { ProgressStore } from '../../src/storage/progressStore';

const { missions } = loadMissions();

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => void map.set(key, value),
    removeItem: (key: string) => void map.delete(key),
  };
}

describe('ProgressStore', () => {
  it('unlocks missions in order, keeps the best stars and survives a reload', () => {
    const storage = memoryStorage();
    const store = new ProgressStore(storage);
    const first = missions[0]!;
    expect([0, 1, 2].map((i) => store.isUnlocked(missions, i))).toEqual([true, false, false]);
    store.completeMission(first, { missionId: first.id, stars: 3, coins: 10 });
    store.completeMission(first, { missionId: first.id, stars: 1, coins: 10 });

    const reloaded = new ProgressStore(storage);
    expect([0, 1, 2].map((i) => reloaded.isUnlocked(missions, i))).toEqual([true, true, false]);
    expect(reloaded.progress).toMatchObject({ coins: 20, collection: ['golden_apple'] });
    expect(reloaded.progress.missions[first.id]?.stars).toBe(3);
  });

  it('marks a word as weak after repeated misses and clears it once it is said', () => {
    const store = new ProgressStore(memoryStorage());
    const attempt = (outcome: 'fail' | 'success') =>
      ({
        evaluation: { outcome },
        missedWords: outcome === 'fail' ? ['apple'] : [],
        heardWords: outcome === 'fail' ? [] : ['apple'],
      }) as unknown as Attempt;
    store.recordAttempt(attempt('fail'));
    expect(store.weakWords).toEqual([]);
    store.recordAttempt(attempt('fail'));
    expect(store.weakWords).toEqual(['apple']);
    store.recordAttempt(attempt('success'));
    expect(store.weakWords).toEqual([]);
  });

  it('starts fresh when the saved data is damaged', () => {
    const storage = memoryStorage();
    storage.setItem('learn-english/progress', '{"coins":');
    expect(new ProgressStore(storage).progress.coins).toBe(0);
  });
});

describe('summarize', () => {
  it('counts completed turns, not attempts', () => {
    const record = (change: Partial<AttemptRecord>) =>
      ({ outcome: 'success', input: 'speech', attempt: 1, latency_ms: 500, ...change }) as AttemptRecord;
    expect(
      summarize([
        record({ outcome: 'fail' }),
        record({ attempt: 2, latency_ms: 900 }),
        record({ attempt: 3, outcome: 'partial', latency_ms: 1000 }),
        record({ input: 'choice', latency_ms: null }),
      ]),
    ).toEqual({ turnsCompleted: 3, withinTwoAttempts: 1, medianLatencyMs: 900 });
  });
});

describe('readAlternatives', () => {
  it('orders guesses by confidence and falls back to the plain text', () => {
    const json = JSON.stringify({ NBest: [{ Display: 'A pull.', Confidence: 0.3 }, { Display: 'Apple.', Confidence: 0.9 }] });
    expect(readAlternatives(json, 'x')).toEqual(['Apple.', 'A pull.']);
    expect(readAlternatives(undefined, 'Apple.')).toEqual(['Apple.']);
    expect(readAlternatives('{}', '')).toEqual([]);
  });
});

describe('token worker', () => {
  const env = (allow = true): Env => ({
    AZURE_SPEECH_KEY: 'secret-key',
    AZURE_SPEECH_REGION: 'westeurope',
    ALLOWED_ORIGINS: 'https://game.example, http://localhost:5173',
    RATE_LIMITER: { limit: async () => ({ success: allow }) },
  });
  const request = (method = 'POST', origin = 'https://game.example') =>
    new Request('https://token.example/', { method, headers: { Origin: origin } });
  const azure = vi.fn<typeof fetch>();
  vi.stubGlobal('fetch', azure);
  afterEach(() => azure.mockReset());

  it('returns a token without exposing the key', async () => {
    azure.mockResolvedValue(new Response('short-lived'));
    const response = await worker.fetch(request(), env());
    expect(response.headers.get('Access-Control-Allow-Origin')).toBe('https://game.example');
    expect(await response.json()).toEqual({ token: 'short-lived', region: 'westeurope' });
  });

  it('refuses other origins, other methods and floods without calling Azure', async () => {
    expect((await worker.fetch(request('POST', 'https://evil.example'), env())).status).toBe(403);
    expect((await worker.fetch(request('GET'), env())).status).toBe(405);
    expect((await worker.fetch(request(), env(false))).status).toBe(429);
    expect((await worker.fetch(request('OPTIONS'), env())).status).toBe(204);
    expect(azure).not.toHaveBeenCalled();
  });

  it('reports an Azure failure', async () => {
    azure.mockResolvedValue(new Response('denied', { status: 401 }));
    expect((await worker.fetch(request(), env())).status).toBe(502);
  });
});
