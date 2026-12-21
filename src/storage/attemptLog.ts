import type { Attempt, TechnicalFault } from '../core/missionRunner';
import type { SpeechEngine } from '../speech/SpeechRecognizer';

const DB_NAME = 'learn-english';
const STORE = 'attempts';

/** One line of the user test. Holds the recognized text, never audio or anything that identifies the child. */
export interface AttemptRecord {
  /** Random for every page load, to tell test sessions apart. */
  session: string;
  at: string;
  mission: string;
  turn: string;
  attempt: number;
  input: 'speech' | 'choice';
  engine: SpeechEngine;
  transcript: string;
  alternatives: string[];
  outcome: 'success' | 'partial' | 'fail' | 'fault';
  reason: string | null;
  /** From the end of speech to the start of the feedback. */
  latency_ms: number | null;
}

export class AttemptLog {
  private readonly session = crypto.randomUUID();
  private database: Promise<IDBDatabase> | null = null;

  addAttempt(attempt: Attempt, engine: SpeechEngine, latencyMs: number | null): Promise<void> {
    return this.add({
      ...this.stamp(engine),
      mission: attempt.missionId,
      turn: attempt.turnId,
      attempt: attempt.attempt,
      input: attempt.input,
      transcript: attempt.evaluation.transcript,
      alternatives: attempt.alternatives,
      outcome: attempt.evaluation.outcome,
      reason: attempt.evaluation.reason ?? null,
      latency_ms: latencyMs === null ? null : Math.round(latencyMs),
    });
  }

  addFault(mission: string, turn: string, attempt: number, engine: SpeechEngine, fault: TechnicalFault): Promise<void> {
    return this.add({
      ...this.stamp(engine),
      mission,
      turn,
      attempt,
      input: 'speech',
      transcript: '',
      alternatives: [],
      outcome: 'fault',
      reason: fault,
      latency_ms: null,
    });
  }

  async all(): Promise<AttemptRecord[]> {
    const database = await this.open();
    return new Promise((resolve, reject) => {
      const request = database.transaction(STORE).objectStore(STORE).getAll();
      request.onsuccess = () => resolve(request.result as AttemptRecord[]);
      request.onerror = () => reject(request.error);
    });
  }

  async clear(): Promise<void> {
    await this.write((store) => store.clear());
  }

  private stamp(engine: SpeechEngine) {
    return { session: this.session, at: new Date().toISOString(), engine };
  }

  /** Logging must never interrupt the game. */
  private async add(record: AttemptRecord): Promise<void> {
    try {
      await this.write((store) => store.add(record));
    } catch (error) {
      console.warn('Attempt was not logged', error);
    }
  }

  private async write(change: (store: IDBObjectStore) => void): Promise<void> {
    const database = await this.open();
    await new Promise<void>((resolve, reject) => {
      const transaction = database.transaction(STORE, 'readwrite');
      change(transaction.objectStore(STORE));
      transaction.oncomplete = () => resolve();
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  }

  private open(): Promise<IDBDatabase> {
    this.database ??= new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE, { autoIncrement: true });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    return this.database;
  }
}

export interface LogSummary {
  /** Turns that ended in success. */
  turnsCompleted: number;
  /** Of those, how many needed at most two counted attempts and no picking. */
  withinTwoAttempts: number;
  medianLatencyMs: number | null;
}

/** The numbers the specification uses to decide whether the prototype passed. */
export function summarize(records: AttemptRecord[]): LogSummary {
  const completed = records.filter((record) => record.outcome === 'success' || record.outcome === 'partial');
  const latencies = records.flatMap((record) => record.latency_ms ?? []).sort((a, b) => a - b);
  return {
    turnsCompleted: completed.length,
    withinTwoAttempts: completed.filter((record) => record.input === 'speech' && record.attempt <= 2).length,
    medianLatencyMs: latencies[Math.floor(latencies.length / 2)] ?? null,
  };
}
