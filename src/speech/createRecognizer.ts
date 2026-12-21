import { MockRecognizer } from './mockRecognizer';
import { isMoonshineInstalled, MoonshineRecognizer } from './moonshineRecognizer';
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
 * Moonshine, on the device, when its files are installed. Otherwise the browser's recognizer.
 * The choice is made once, before the parent is asked: a failing Moonshine is never replaced
 * by the browser's recognizer, which would send the child's voice away. The game offers choices instead.
 */
export async function createRecognizer(requested: string | null): Promise<SpeechRecognizer> {
  if (requested === 'mock') return new MockRecognizer();
  if (requested !== 'web' && (await isMoonshineInstalled())) return new MoonshineRecognizer();
  if (requested === 'moonshine') console.warn('The model is not installed. Run "npm run setup-speech".');
  return isWebSpeechSupported() ? new WebSpeechRecognizer() : new NoRecognizer();
}
