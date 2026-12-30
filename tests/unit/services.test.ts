import { describe, expect, it } from 'vitest';
import { loadMissions } from '../../scripts/loadMissions';
import type { Attempt } from '../../src/core/missionRunner';
import { Endpointer } from '../../src/speech/endpointer';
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

describe('Endpointer', () => {
  /** Plays [loudness, milliseconds] pieces and reports when the recording stopped. */
  const listen = (...pieces: [number, number][]) => {
    const endpointer = new Endpointer();
    let time = 0;
    for (const [rms, length] of pieces) {
      for (let t = 0; t < length; t += 32) {
        time += 32;
        if (endpointer.push(rms, 32)) return { time, speech: endpointer.speech };
      }
    }
    return { time: null, speech: endpointer.speech };
  };

  it('stops shortly after the child finished, and keeps a margin around the speech', () => {
    const { time, speech } = listen([0.002, 1000], [0.1, 600], [0.002, 3000]);
    expect(time).toBeGreaterThan(2400);
    expect(time).toBeLessThan(2650);
    expect(speech!.from).toBeGreaterThan(850);
    expect(speech!.from).toBeLessThan(950);
    expect(speech!.to).toBeGreaterThan(1650);
    expect(speech!.to).toBeLessThan(1800);
    expect(speech!.endedAgo).toBeGreaterThanOrEqual(900);
  });
  it('waits through a pause between words', () => {
    const { speech } = listen([0.002, 300], [0.1, 300], [0.002, 700], [0.1, 300], [0.002, 2000]);
    expect(speech!.to - speech!.from).toBeGreaterThan(1500);
  });
  it('gives up when nothing was said, and ignores clicks and steady noise', () => {
    expect(listen([0.002, 9000])).toMatchObject({ speech: null });
    expect(listen([0.002, 500], [0.3, 32], [0.002, 9000]).speech).toBeNull();
    expect(listen([0.011, 9000]).speech).toBeNull();
  });
  it('never records longer than the limit', () => {
    expect(listen([0.1, 20_000]).time).toBeLessThanOrEqual(8032);
  });
});
