import { SpeechError, type ListenOptions, type SpeechRecognizer, type SpeechResult } from './SpeechRecognizer';

/**
 * Replaces the microphone with a text box, for tests and for working without a microphone.
 * Separate alternatives with "|". An empty text is silence and "!network" is a network fault.
 */
export class MockRecognizer implements SpeechRecognizer {
  readonly engine = 'mock';
  private abortCurrent: (() => void) | null = null;

  listen({ onPartial, onSpeechEnd }: ListenOptions): Promise<SpeechResult> {
    return new Promise((resolve, reject) => {
      const form = document.createElement('form');
      form.className = 'mock-speech';
      form.dir = 'ltr';
      const input = document.createElement('input');
      input.placeholder = 'say…';
      input.setAttribute('aria-label', 'mock speech');
      form.append(input);
      document.body.append(form);
      input.focus();

      const close = () => {
        form.remove();
        this.abortCurrent = null;
      };
      input.oninput = () => onPartial?.(input.value);
      form.onsubmit = (event) => {
        event.preventDefault();
        close();
        onSpeechEnd?.();
        const text = input.value.trim();
        if (text === '!network') reject(new SpeechError('network'));
        else resolve({ alternatives: text ? text.split('|') : [], speechEndedAt: performance.now() });
      };
      this.abortCurrent = () => {
        close();
        reject(new SpeechError('aborted'));
      };
    });
  }

  abort(): void {
    this.abortCurrent?.();
  }
}
