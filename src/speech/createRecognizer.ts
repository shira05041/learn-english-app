import { AzureRecognizer } from './azureRecognizer';
import { MockRecognizer } from './mockRecognizer';
import { SpeechError, type SpeechRecognizer } from './SpeechRecognizer';
import { isWebSpeechSupported, WebSpeechRecognizer } from './webSpeechRecognizer';

/** Used when the browser cannot recognize speech: every turn is answered by picking. */
class NoRecognizer implements SpeechRecognizer {
  readonly engine = 'none';
  listen(): Promise<never> {
    return Promise.reject(new SpeechError('unsupported'));
  }
  abort(): void {}
}

/**
 * Azure when it is configured, otherwise the browser's recognizer.
 * A failing Azure is never replaced silently by the browser's recognizer, because the parent
 * agreed to one destination for the child's voice. The game offers choices instead.
 */
export function createRecognizer(requested: string | null, tokenUrl: string | undefined): SpeechRecognizer {
  if (requested === 'mock') return new MockRecognizer();
  if (requested !== 'web' && tokenUrl) return new AzureRecognizer(tokenUrl);
  if (requested === 'azure') console.warn('VITE_TOKEN_URL is not set, so Azure is unavailable');
  return isWebSpeechSupported() ? new WebSpeechRecognizer() : new NoRecognizer();
}
