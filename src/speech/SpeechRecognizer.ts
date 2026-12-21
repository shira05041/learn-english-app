import type { TechnicalFault } from '../core/missionRunner';

export type SpeechEngine = 'moonshine' | 'web' | 'mock' | 'none';

export const MAX_RECORDING_MS = 8000;

export interface ListenOptions {
  phraseHints: string[];
  onPartial?: (text: string) => void;
  /** Recording ended; the final text is still being worked out. */
  onSpeechEnd?: () => void;
  /** Microphone loudness from 0 to 1. Engines that cannot measure it never call this. */
  onLevel?: (level: number) => void;
}

export interface SpeechResult {
  /** Best guess first. Empty when nothing was heard. */
  alternatives: string[];
  /** performance.now() when the child stopped speaking. */
  speechEndedAt: number;
}

export interface SpeechRecognizer {
  readonly engine: SpeechEngine;
  /** Records one utterance. Rejects with SpeechError when the fault is technical. */
  listen(options: ListenOptions): Promise<SpeechResult>;
  /** Drops the current recording. Its listen() promise rejects with an "aborted" SpeechError. */
  abort(): void;
}

export class SpeechError extends Error {
  constructor(
    readonly kind: TechnicalFault | 'aborted',
    detail = '',
  ) {
    super(detail ? `${kind}: ${detail}` : kind);
  }
}
