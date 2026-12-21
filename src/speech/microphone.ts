import captureUrl from './capture.worklet.js?url&no-inline';
import { Endpointer } from './endpointer';
import { SpeechError } from './SpeechRecognizer';

/** What the speech model expects. */
export const SAMPLE_RATE = 16_000;

export interface Utterance {
  /** Mono audio at SAMPLE_RATE, or null when nothing was said. Lives in memory only. */
  samples: Float32Array | null;
  /** performance.now() when the child stopped speaking. */
  speechEndedAt: number;
}

/** Records one utterance and stops by itself when the child is done. */
export async function recordUtterance(onLevel: ((level: number) => void) | undefined, signal: AbortSignal): Promise<Utterance> {
  const stream = await openMicrophone();
  // The browser converts the microphone's own rate to the rate of the context.
  const context = new AudioContext({ sampleRate: SAMPLE_RATE });
  try {
    signal.throwIfAborted();
    await context.audioWorklet.addModule(captureUrl);
    signal.throwIfAborted();
    const capture = new AudioWorkletNode(context, 'capture', { channelCount: 1, channelCountMode: 'explicit' });
    context.createMediaStreamSource(stream).connect(capture);
    await context.resume();
    return await collect(capture, onLevel, signal);
  } finally {
    stream.getTracks().forEach((track) => track.stop());
    void context.close();
  }
}

function collect(capture: AudioWorkletNode, onLevel: ((level: number) => void) | undefined, signal: AbortSignal): Promise<Utterance> {
  return new Promise((resolve, reject) => {
    const chunks: Float32Array[] = [];
    const endpointer = new Endpointer();
    signal.addEventListener('abort', () => reject(signal.reason as Error), { once: true });
    capture.port.onmessage = ({ data }: MessageEvent<Float32Array>) => {
      chunks.push(data);
      const rms = Math.sqrt(data.reduce((sum, sample) => sum + sample * sample, 0) / data.length);
      onLevel?.(Math.min(1, rms * 8));
      if (!endpointer.push(rms, (data.length / SAMPLE_RATE) * 1000)) return;
      capture.port.onmessage = null;
      const { speech } = endpointer;
      resolve({
        samples: speech && cut(chunks, speech.from, speech.to),
        speechEndedAt: performance.now() - (speech?.endedAgo ?? 0),
      });
    };
  });
}

function cut(chunks: Float32Array[], fromMs: number, toMs: number): Float32Array {
  const all = new Float32Array(chunks.reduce((sum, chunk) => sum + chunk.length, 0));
  let offset = 0;
  for (const chunk of chunks) {
    all.set(chunk, offset);
    offset += chunk.length;
  }
  return all.slice((fromMs / 1000) * SAMPLE_RATE, (toMs / 1000) * SAMPLE_RATE);
}

async function openMicrophone(): Promise<MediaStream> {
  if (!navigator.mediaDevices?.getUserMedia) throw new SpeechError('unsupported', 'no microphone access');
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
    });
  } catch (error) {
    throw new SpeechError('permission', String(error));
  }
}
