import { z } from 'zod';
import type { Attempt, MissionResult } from '../core/missionRunner';
import type { Mission } from '../core/schema';

const KEY = 'learn-english/progress';
/** A word counts as weak once it was missed this many times more than it was said. */
const WEAK_FROM = 2;

const progressSchema = z.object({
  version: z.literal(1),
  profile_id: z.string(),
  coins: z.number(),
  collection: z.array(z.string()),
  missions: z.record(z.string(), z.object({ stars: z.number().min(0).max(3), completed_at: z.string() })),
  word_misses: z.record(z.string(), z.number()),
  /** The recognizer the parent agreed to. A different one needs a new consent. */
  consent: z.object({ engine: z.string(), at: z.string() }).nullable(),
});
export type Progress = z.output<typeof progressSchema>;

type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function emptyProgress(): Progress {
  return {
    version: 1,
    profile_id: crypto.randomUUID(),
    coins: 0,
    collection: [],
    missions: {},
    word_misses: {},
    consent: null,
  };
}

export class ProgressStore {
  private data: Progress;

  constructor(private readonly storage: KeyValueStorage) {
    this.data = this.read();
  }

  get progress(): Readonly<Progress> {
    return this.data;
  }

  get weakWords(): string[] {
    return Object.entries(this.data.word_misses)
      .filter(([, misses]) => misses >= WEAK_FROM)
      .sort(([, a], [, b]) => b - a)
      .map(([word]) => word);
  }

  /** `missions` in playing order: each one opens when the one before it is completed. */
  isUnlocked(missions: Mission[], index: number): boolean {
    return index === 0 || missions[index - 1]!.id in this.data.missions;
  }

  recordAttempt({ missedWords, heardWords, evaluation }: Attempt): void {
    const misses = { ...this.data.word_misses };
    for (const word of missedWords) misses[word] = (misses[word] ?? 0) + 1;
    if (evaluation.outcome !== 'fail') {
      for (const word of heardWords) {
        const left = (misses[word] ?? 0) - 1;
        if (left > 0) misses[word] = left;
        else delete misses[word];
      }
    }
    this.save({ word_misses: misses });
  }

  completeMission(mission: Mission, { stars, coins }: MissionResult): void {
    const before = this.data.missions[mission.id];
    const collectible = mission.reward.collectible.id;
    this.save({
      coins: this.data.coins + coins,
      collection: this.data.collection.includes(collectible)
        ? this.data.collection
        : [...this.data.collection, collectible],
      missions: {
        ...this.data.missions,
        [mission.id]: { stars: Math.max(stars, before?.stars ?? 0), completed_at: new Date().toISOString() },
      },
    });
  }

  setConsent(engine: string | null): void {
    this.save({ consent: engine ? { engine, at: new Date().toISOString() } : null });
  }

  reset(): void {
    this.storage.removeItem(KEY);
    this.data = emptyProgress();
  }

  private read(): Progress {
    try {
      const parsed = progressSchema.safeParse(JSON.parse(this.storage.getItem(KEY) ?? 'null'));
      if (parsed.success) return parsed.data;
    } catch {
      // Unreadable or blocked storage: start fresh.
    }
    return emptyProgress();
  }

  private save(change: Partial<Progress>): void {
    this.data = { ...this.data, ...change };
    try {
      this.storage.setItem(KEY, JSON.stringify(this.data));
    } catch (error) {
      console.warn('Progress could not be saved', error);
    }
  }
}
