import { recordUtterance } from './microphone';
import type { WorkerReply, WorkerRequest } from './moonshine.worker';
import { SpeechError, type ListenOptions, type SpeechRecognizer, type SpeechResult } from './SpeechRecognizer';

/** Longest wait for the model to load or to answer before the game offers choices instead. */
const LOAD_TIMEOUT_MS = 60_000;
const ANSWER_TIMEOUT_MS = 10_000;

/** True when the model files were installed with "npm run setup-speech". */
export async function isMoonshineInstalled(): Promise<boolean> {
  try {
    const response = await fetch(`${import.meta.env.BASE_URL}models/moonshine-tiny/config.json`);
    // Servers of single-page apps answer missing files with the page itself.
    return response.ok && !(response.headers.get('content-type') ?? '').includes('html');
  } catch {
    return false;
  }
}

/** Recognizes speech on the device itself. The child's voice is never sent anywhere. */
export class MoonshineRecognizer implements SpeechRecognizer {
  readonly engine = 'moonshine';
  private readonly worker = new Worker(new URL('./moonshine.worker.ts', import.meta.url), { type: 'module' });
  private readonly ready: Promise<void>;
  private readonly waiting = new Map<number, { resolve: (text: string) => void; reject: (error: SpeechError) => void }>();
  private nextId = 0;
  private current: AbortController | null = null;

  constructor() {
    this.ready = new Promise((resolve, reject) => {
      const fail = (message: string) => reject(new SpeechError('unsupported', message));
      this.worker.onerror = (event) => fail(event.message);
      this.worker.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
        if (data.type === 'ready') resolve();
        else if (data.type === 'failed') fail(data.message);
        else {
          const request = this.waiting.get(data.id);
          this.waiting.delete(data.id);
          if (data.type === 'text') request?.resolve(data.text);
          else request?.reject(new SpeechError('unsupported', data.message));
        }
      };
    });
    // Reported by listen(); without this the browser also reports it as unhandled.
    this.ready.catch(() => {});
  }

  async listen({ onLevel, onSpeechEnd }: ListenOptions): Promise<SpeechResult> {
    const controller = new AbortController();
    this.current = controller;
    const aborted = new Promise<never>((_, reject) => {
      controller.signal.addEventListener('abort', () => reject(controller.signal.reason as SpeechError));
    });
    aborted.catch(() => {});
    try {
      const { samples, speechEndedAt } = await recordUtterance(onLevel, controller.signal);
      onSpeechEnd?.();
      if (!samples) return { alternatives: [], speechEndedAt };
      await Promise.race([this.ready, aborted, timeout(LOAD_TIMEOUT_MS, 'the model did not load')]);
      const text = await Promise.race([this.transcribe(samples), aborted, timeout(ANSWER_TIMEOUT_MS, 'the model did not answer')]);
      return { alternatives: text ? [text] : [], speechEndedAt };
    } catch (error) {
      throw error instanceof SpeechError ? error : new SpeechError('unsupported', String(error));
    } finally {
      this.current = null;
    }
  }

  abort(): void {
    this.current?.abort(new SpeechError('aborted'));
  }

  private transcribe(samples: Float32Array): Promise<string> {
    return new Promise((resolve, reject) => {
      const id = this.nextId++;
      this.waiting.set(id, { resolve, reject });
      this.worker.postMessage({ id, samples } satisfies WorkerRequest, [samples.buffer]);
    });
  }
}

function timeout(ms: number, message: string): Promise<never> {
  return new Promise((_, reject) => setTimeout(() => reject(new SpeechError('unsupported', message)), ms));
}
