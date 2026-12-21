import { MAX_RECORDING_MS, SpeechError, type ListenOptions, type SpeechRecognizer, type SpeechResult } from './SpeechRecognizer';

// TypeScript's DOM library does not describe this API, so the parts in use are declared here.
interface WebSpeechEvent {
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
interface WebSpeech {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: WebSpeechEvent) => void) | null;
  onspeechend: (() => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type WebSpeechConstructor = new () => WebSpeech;

function findConstructor(): WebSpeechConstructor | undefined {
  const scope = window as unknown as Record<string, WebSpeechConstructor | undefined>;
  return scope.SpeechRecognition ?? scope.webkitSpeechRecognition;
}

export function isWebSpeechSupported(): boolean {
  return findConstructor() !== undefined;
}

/** The browser's free recognizer. Chrome sends the audio to Google, so it is meant for development. */
export class WebSpeechRecognizer implements SpeechRecognizer {
  readonly engine = 'web';
  private abortCurrent: (() => void) | null = null;

  listen({ onPartial, onSpeechEnd }: ListenOptions): Promise<SpeechResult> {
    const Recognition = findConstructor();
    if (!Recognition) return Promise.reject(new SpeechError('unsupported'));

    return new Promise((resolve, reject) => {
      const recognition = new Recognition();
      recognition.lang = 'en-US';
      recognition.interimResults = true;
      recognition.maxAlternatives = 5;

      let partial = '';
      let speechEndedAt: number | null = null;
      let settled = false;

      const markSpeechEnd = () => {
        if (speechEndedAt !== null) return;
        speechEndedAt = performance.now();
        onSpeechEnd?.();
      };
      const settle = (finish: () => void) => {
        if (settled) return;
        settled = true;
        clearTimeout(stopTimer);
        clearTimeout(giveUpTimer);
        this.abortCurrent = null;
        finish();
      };
      const succeed = (alternatives: string[]) =>
        settle(() => resolve({ alternatives, speechEndedAt: speechEndedAt ?? performance.now() }));
      const fail = (error: SpeechError) => settle(() => reject(error));

      const stopTimer = setTimeout(() => {
        markSpeechEnd();
        recognition.stop();
      }, MAX_RECORDING_MS);
      // Some browsers never report the end after stop().
      const giveUpTimer = setTimeout(() => {
        succeed(partial ? [partial] : []);
        recognition.abort();
      }, MAX_RECORDING_MS + 3000);

      recognition.onresult = (event) => {
        const last = event.results[event.results.length - 1];
        if (!last) return;
        if (last.isFinal) {
          markSpeechEnd();
          succeed(Array.from(last, (alternative) => alternative.transcript));
          recognition.abort();
        } else {
          partial = last[0]?.transcript ?? partial;
          onPartial?.(partial);
        }
      };
      recognition.onspeechend = markSpeechEnd;
      recognition.onerror = ({ error }) => {
        if (error === 'no-speech') succeed([]);
        else if (error === 'network') fail(new SpeechError('network'));
        else if (error === 'aborted') fail(new SpeechError('aborted'));
        else if (error === 'not-allowed' || error === 'audio-capture') fail(new SpeechError('permission', error));
        else fail(new SpeechError('unsupported', error));
      };
      recognition.onend = () => succeed(partial ? [partial] : []);

      this.abortCurrent = () => {
        fail(new SpeechError('aborted'));
        recognition.abort();
      };
      try {
        recognition.start();
      } catch (error) {
        fail(new SpeechError('unsupported', String(error)));
      }
    });
  }

  abort(): void {
    this.abortCurrent?.();
  }
}
