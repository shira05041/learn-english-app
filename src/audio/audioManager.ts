import type { Clip } from '../core/audioClips';

export interface AudioManifestEntry {
  text: string;
  voice: string;
  /** Start time of each word in milliseconds. */
  words: number[];
}
export type AudioManifest = Record<string, AudioManifestEntry>;

export type SoundEffect = 'success' | 'retry' | 'coin' | 'listen' | 'unlock';

/** Notes as [frequency in Hz, start in seconds, length in seconds]. */
const EFFECTS: Record<SoundEffect, [number, number, number][]> = {
  success: [[523, 0, 0.14], [659, 0.11, 0.14], [784, 0.22, 0.3]],
  retry: [[392, 0, 0.16], [349, 0.15, 0.22]],
  coin: [[988, 0, 0.08], [1319, 0.08, 0.26]],
  listen: [[660, 0, 0.1]],
  /** A new place or mission opens on the map. */
  unlock: [[392, 0, 0.16], [523, 0.14, 0.16], [659, 0.28, 0.16], [784, 0.42, 0.4]],
};

/** Plays one line at a time. Uses recorded files, and the device's own voice for lines without one. */
export class AudioManager {
  private context: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private manifest: Promise<AudioManifest> | null = null;
  private readonly buffers = new Map<string, Promise<AudioBuffer>>();
  private stopCurrent: (() => void) | null = null;
  private syntheticVoice = false;

  /** `silent` skips every sound, for automated tests. */
  constructor(private readonly silent = false) {}

  /** Must be called from a tap: browsers keep audio locked until then. */
  unlock(): void {
    if (this.silent) return;
    if (!this.context) {
      this.context = new AudioContext();
      this.analyser = this.context.createAnalyser();
      this.analyser.fftSize = 512;
      this.analyser.connect(this.context.destination);
      if ('speechSynthesis' in window) speechSynthesis.speak(new SpeechSynthesisUtterance(''));
    }
    void this.context.resume();
  }

  /** Resolves when the line ended or was stopped. `onWord` reports the index of the word being spoken. */
  async play(clip: Clip, onWord?: (index: number) => void): Promise<void> {
    this.stop();
    if (this.silent) return;
    let stopped = false;
    this.stopCurrent = () => (stopped = true);

    const entry = (await this.loadManifest())[clip.key];
    if (stopped) return;
    // A recording of an older wording must not contradict the text on screen.
    if (entry?.text === clip.text && this.context) {
      try {
        const buffer = await this.loadBuffer(clip.key);
        if (stopped) return;
        return await this.playBuffer(buffer, entry.words, onWord);
      } catch (error) {
        console.warn(`Could not play ${clip.key}`, error);
        if (stopped) return;
      }
    }
    await this.speak(clip, onWord);
  }

  stop(): void {
    this.stopCurrent?.();
    this.stopCurrent = null;
  }

  effect(name: SoundEffect): void {
    const context = this.context;
    if (this.silent || !context) return;
    for (const [frequency, start, length] of EFFECTS[name]) {
      const oscillator = context.createOscillator();
      const gain = context.createGain();
      const at = context.currentTime + start;
      oscillator.type = 'triangle';
      oscillator.frequency.value = frequency;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(0.2, at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
      // Connected past the analyser, so effects do not move the character's mouth.
      oscillator.connect(gain).connect(context.destination);
      oscillator.start(at);
      oscillator.stop(at + length);
    }
  }

  /** Loudness of the line being played, 0 to 1, for the character's mouth. */
  level(): number {
    if (this.syntheticVoice) return 0.35 + 0.35 * Math.sin(performance.now() / 70);
    if (!this.analyser || !this.stopCurrent) return 0;
    const samples = new Uint8Array(this.analyser.fftSize);
    this.analyser.getByteTimeDomainData(samples);
    let peak = 0;
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample - 128) / 128);
    return Math.min(1, peak * 1.8);
  }

  private loadManifest(): Promise<AudioManifest> {
    this.manifest ??= fetch(`${import.meta.env.BASE_URL}audio/manifest.json`)
      .then((response) => (response.ok ? (response.json() as Promise<AudioManifest>) : {}))
      .catch(() => ({}));
    return this.manifest;
  }

  private loadBuffer(key: string): Promise<AudioBuffer> {
    let buffer = this.buffers.get(key);
    if (!buffer) {
      buffer = fetch(`${import.meta.env.BASE_URL}audio/${key}.mp3`).then(async (response) => {
        if (!response.ok) throw new Error(`HTTP ${response.status}`);
        return this.context!.decodeAudioData(await response.arrayBuffer());
      });
      buffer.catch(() => this.buffers.delete(key));
      this.buffers.set(key, buffer);
    }
    return buffer;
  }

  private playBuffer(buffer: AudioBuffer, words: number[], onWord?: (index: number) => void): Promise<void> {
    return new Promise((resolve) => {
      const source = this.context!.createBufferSource();
      source.buffer = buffer;
      source.connect(this.analyser!);
      const timers = onWord ? words.map((ms, i) => setTimeout(() => onWord(i), ms)) : [];
      const finish = () => {
        timers.forEach(clearTimeout);
        // The clock may be frozen when the tab loses audio, so the end is also timed.
        clearTimeout(guard);
        this.stopCurrent = null;
        resolve();
      };
      const guard = setTimeout(finish, buffer.duration * 1000 + 1500);
      source.onended = finish;
      this.stopCurrent = () => {
        source.onended = null;
        source.stop();
        finish();
      };
      source.start();
    });
  }

  private speak(clip: Clip, onWord?: (index: number) => void): Promise<void> {
    if (!('speechSynthesis' in window)) return Promise.resolve();
    const lang = clip.voice === 'npc' ? 'en-US' : 'he-IL';
    const voices = speechSynthesis.getVoices();
    const voice =
      voices.find((v) => v.lang.replace('_', '-') === lang) ??
      voices.find((v) => v.lang.toLowerCase().startsWith(lang.slice(0, 2)));
    // Without a Hebrew voice the text would come out as noise or silence.
    if (voices.length > 0 && !voice) {
      console.warn(`This device has no ${lang} voice for "${clip.key}". Run "npm run generate-audio".`);
      return Promise.resolve();
    }

    return new Promise((resolve) => {
      const utterance = new SpeechSynthesisUtterance(clip.text);
      utterance.lang = lang;
      if (voice) utterance.voice = voice;
      utterance.rate = clip.slow ? 0.6 : 0.92;
      if (clip.voice === 'npc') utterance.pitch = 0.85;
      const starts = [...clip.text.matchAll(/\S+/g)].map((match) => match.index);
      utterance.onboundary = (event) => {
        const index = starts.findLastIndex((start) => start <= event.charIndex);
        if (index >= 0) onWord?.(index);
      };
      const finish = () => {
        clearTimeout(guard);
        this.syntheticVoice = false;
        this.stopCurrent = null;
        resolve();
      };
      // Browsers sometimes drop the end event.
      const guard = setTimeout(finish, 3000 + clip.text.length * (clip.slow ? 220 : 130));
      utterance.onend = finish;
      utterance.onerror = finish;
      this.stopCurrent = () => {
        utterance.onend = null;
        utterance.onerror = null;
        speechSynthesis.cancel();
        finish();
      };
      this.syntheticVoice = clip.voice === 'npc';
      speechSynthesis.speak(utterance);
    });
  }
}
