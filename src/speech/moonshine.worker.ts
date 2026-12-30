/** Runs the Moonshine model away from the page, so the bear keeps moving while it works. */
import { env, pipeline, type AutomaticSpeechRecognitionPipeline } from '@huggingface/transformers';
import wasmModuleUrl from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url&no-inline';
import wasmUrl from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';
import { SAMPLE_RATE } from './microphone';

export interface WorkerRequest {
  id: number;
  samples: Float32Array;
}
export type WorkerReply = { type: 'ready' } | { type: 'failed'; message: string } | { type: 'text'; id: number; text: string } | { type: 'error'; id: number; message: string };

const MODEL = 'moonshine-tiny';
/** The paper limits the output to 6 tokens per second of audio, which stops the model from repeating itself. */
const TOKENS_PER_SECOND = 6;
/** Moonshine invents words when it gets less than a second, so short answers are padded with silence. More silence makes it miss them. */
const MIN_SAMPLES = SAMPLE_RATE;
/** Cut from the start for a second try when the model answers with nothing, which rescues some short words. */
const RETRY_CUT_SAMPLES = SAMPLE_RATE * 0.1;

// Everything is served with the game: nothing is requested from other sites while a child plays.
env.allowRemoteModels = false;
env.allowLocalModels = true;
env.localModelPath = `${import.meta.env.BASE_URL}models/`;
env.backends.onnx.wasm!.wasmPaths = { mjs: wasmModuleUrl, wasm: wasmUrl };

const reply = (message: WorkerReply) => self.postMessage(message);

const transcriber = pipeline('automatic-speech-recognition', MODEL, { dtype: 'q8', device: 'wasm' }) as Promise<AutomaticSpeechRecognitionPipeline>;
transcriber
  .then(async (model) => {
    // The first run is slow; doing it now keeps the child's first answer fast.
    await model(new Float32Array(MIN_SAMPLES), { max_new_tokens: 1 });
    reply({ type: 'ready' });
  })
  .catch((error: unknown) => reply({ type: 'failed', message: String(error) }));

async function transcribe(samples: Float32Array): Promise<string> {
  const audio = new Float32Array(Math.max(samples.length, MIN_SAMPLES));
  audio.set(samples);
  const max_new_tokens = Math.ceil((audio.length / SAMPLE_RATE) * TOKENS_PER_SECOND);
  const { text } = (await (await transcriber)(audio, { max_new_tokens })) as { text: string };
  return text.trim();
}

self.onmessage = async ({ data: { id, samples } }: MessageEvent<WorkerRequest>) => {
  try {
    const text = (await transcribe(samples)) || (await transcribe(samples.subarray(RETRY_CUT_SAMPLES)));
    reply({ type: 'text', id, text });
  } catch (error) {
    reply({ type: 'error', id, message: String(error) });
  }
};
