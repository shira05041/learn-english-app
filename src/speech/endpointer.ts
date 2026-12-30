import { MAX_RECORDING_MS } from './SpeechRecognizer';

/** Children pause between words, so the end of speech is declared rather late. */
const END_SILENCE_MS = 900;
const INITIAL_SILENCE_MS = 5000;
/** Shorter sounds are clicks and taps, not words. */
const MIN_SPEECH_MS = 80;
/**
 * Kept before and after the speech, because soft consonants are quieter than the threshold.
 * Not longer: with 300 ms of silence around a short word, Moonshine often answers with nothing.
 */
const MARGIN_MS = 100;

const MIN_THRESHOLD = 0.012;
const START_NOISE = 0.006;
const OVER_NOISE = 3;

/**
 * Follows the loudness of a recording and decides when the child finished speaking.
 * Times are measured in recorded audio, so a slow device does not cut the child off.
 */
export class Endpointer {
  private elapsed = 0;
  private noise = START_NOISE;
  private loudFor = 0;
  private speechStart: number | null = null;
  private lastLoud = 0;

  /** Takes the next piece of audio. Returns true when the recording should stop. */
  push(rms: number, durationMs: number): boolean {
    const loud = rms > Math.max(MIN_THRESHOLD, this.noise * OVER_NOISE);
    this.elapsed += durationMs;
    if (loud) {
      this.loudFor += durationMs;
      if (this.loudFor >= MIN_SPEECH_MS) {
        this.speechStart ??= this.elapsed - this.loudFor;
        this.lastLoud = this.elapsed;
      }
    } else {
      this.loudFor = 0;
      // Falls quickly and rises slowly, so a word is not mistaken for background noise.
      this.noise += (rms - this.noise) * (rms < this.noise ? 0.3 : 0.05);
    }

    if (this.elapsed >= MAX_RECORDING_MS) return true;
    return this.speechStart === null
      ? this.elapsed >= INITIAL_SILENCE_MS
      : this.elapsed - this.lastLoud >= END_SILENCE_MS;
  }

  /** Where the speech is, in milliseconds, or null when nothing was said. */
  get speech(): { from: number; to: number; endedAgo: number } | null {
    if (this.speechStart === null) return null;
    return {
      from: Math.max(0, this.speechStart - MARGIN_MS),
      to: Math.min(this.elapsed, this.lastLoud + MARGIN_MS),
      endedAgo: this.elapsed - this.lastLoud,
    };
  }
}
