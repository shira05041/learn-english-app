import { MAX_RECORDING_MS, SpeechError, type ListenOptions, type SpeechRecognizer, type SpeechResult } from './SpeechRecognizer';

interface Token {
  token: string;
  region: string;
}

// Azure tokens live for 10 minutes.
const TOKEN_REUSE_MS = 9 * 60_000;
const TOKEN_TIMEOUT_MS = 5000;
/** Children pause between words, so the end of speech is declared later than the default. */
const END_SILENCE_MS = '900';
const INITIAL_SILENCE_MS = '5000';

export class AzureRecognizer implements SpeechRecognizer {
  readonly engine = 'azure';
  private cached: { value: Token; expiresAt: number } | null = null;
  private abortCurrent: (() => void) | null = null;

  constructor(private readonly tokenUrl: string) {
    // Fetched ahead of time, so the first words are not lost while the recognizer gets ready.
    void this.getToken().catch(() => {});
    void import('microsoft-cognitiveservices-speech-sdk').catch(() => {});
  }

  async listen(options: ListenOptions): Promise<SpeechResult> {
    let aborted = false;
    this.abortCurrent = () => (aborted = true);
    const stopIfAborted = () => {
      if (aborted) throw new SpeechError('aborted');
    };

    const stream = await openMicrophone();
    let stopMeter = () => {};
    try {
      stopIfAborted();
      const [sdk, { token, region }] = await Promise.all([
        import('microsoft-cognitiveservices-speech-sdk').catch(() => {
          throw new SpeechError('network', 'speech SDK did not load');
        }),
        this.getToken(),
      ]);
      stopIfAborted();
      if (options.onLevel) stopMeter = meter(stream, options.onLevel);
      return await this.recognize(sdk, stream, token, region, options);
    } finally {
      this.abortCurrent = null;
      stopMeter();
      stream.getTracks().forEach((track) => track.stop());
    }
  }

  abort(): void {
    this.abortCurrent?.();
  }

  private recognize(
    sdk: typeof import('microsoft-cognitiveservices-speech-sdk'),
    stream: MediaStream,
    token: string,
    region: string,
    { phraseHints, onPartial, onSpeechEnd }: ListenOptions,
  ): Promise<SpeechResult> {
    const config = sdk.SpeechConfig.fromAuthorizationToken(token, region);
    config.speechRecognitionLanguage = 'en-US';
    config.outputFormat = sdk.OutputFormat.Detailed;
    config.setProperty(sdk.PropertyId.Speech_SegmentationSilenceTimeoutMs, END_SILENCE_MS);
    config.setProperty(sdk.PropertyId.SpeechServiceConnection_InitialSilenceTimeoutMs, INITIAL_SILENCE_MS);
    const recognizer = new sdk.SpeechRecognizer(config, sdk.AudioConfig.fromStreamInput(stream));
    sdk.PhraseListGrammar.fromRecognizer(recognizer).addPhrases(phraseHints);

    return new Promise<SpeechResult>((resolve, reject) => {
      let partial = '';
      let connected = false;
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
        clearTimeout(timer);
        finish();
        recognizer.close();
      };
      const succeed = (alternatives: string[]) =>
        settle(() => resolve({ alternatives, speechEndedAt: speechEndedAt ?? performance.now() }));
      const fail = (error: SpeechError) => settle(() => reject(error));

      const timer = setTimeout(() => {
        markSpeechEnd();
        if (partial) succeed([partial]);
        else if (connected) succeed([]);
        else fail(new SpeechError('network', 'no connection to the speech service'));
      }, MAX_RECORDING_MS);

      recognizer.sessionStarted = () => (connected = true);
      recognizer.speechEndDetected = markSpeechEnd;
      recognizer.recognizing = (_, event) => {
        partial = event.result.text;
        onPartial?.(partial);
      };
      this.abortCurrent = () => fail(new SpeechError('aborted'));

      recognizer.recognizeOnceAsync(
        (result) => {
          markSpeechEnd();
          if (result.reason === sdk.ResultReason.RecognizedSpeech) {
            const json = result.properties.getProperty(sdk.PropertyId.SpeechServiceResponse_JsonResult);
            succeed(readAlternatives(json, result.text));
          } else if (result.reason === sdk.ResultReason.Canceled) {
            const details = sdk.CancellationDetails.fromResult(result);
            if (details.reason === sdk.CancellationReason.Error) {
              // The token may be the problem, so the next attempt asks for a new one.
              this.cached = null;
              fail(new SpeechError('network', details.errorDetails));
            } else succeed([]);
          } else succeed([]);
        },
        (error) => fail(new SpeechError('network', error)),
      );
    });
  }

  private async getToken(): Promise<Token> {
    if (this.cached && this.cached.expiresAt > performance.now()) return this.cached.value;
    try {
      const response = await fetch(this.tokenUrl, { method: 'POST', signal: AbortSignal.timeout(TOKEN_TIMEOUT_MS) });
      if (!response.ok) throw new Error(`token service answered ${response.status}`);
      const value = (await response.json()) as Token;
      this.cached = { value, expiresAt: performance.now() + TOKEN_REUSE_MS };
      return value;
    } catch (error) {
      throw new SpeechError('network', String(error));
    }
  }
}

/** Reads the guesses out of Azure's detailed response, best first. */
export function readAlternatives(json: string | undefined, fallback: string): string[] {
  try {
    const parsed = JSON.parse(json ?? '') as { NBest?: { Display?: string; Confidence?: number }[] };
    const texts = [...(parsed.NBest ?? [])]
      .sort((a, b) => (b.Confidence ?? 0) - (a.Confidence ?? 0))
      .flatMap((guess) => (guess.Display ? [guess.Display] : []));
    if (texts.length > 0) return texts;
  } catch {
    // Not JSON: the plain text is used below.
  }
  return fallback ? [fallback] : [];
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

function meter(stream: MediaStream, onLevel: (level: number) => void): () => void {
  const context = new AudioContext();
  const analyser = context.createAnalyser();
  analyser.fftSize = 512;
  context.createMediaStreamSource(stream).connect(analyser);
  const samples = new Uint8Array(analyser.fftSize);
  const timer = setInterval(() => {
    analyser.getByteTimeDomainData(samples);
    let peak = 0;
    for (const sample of samples) peak = Math.max(peak, Math.abs(sample - 128) / 128);
    onLevel(Math.min(1, peak * 2.5));
  }, 60);
  return () => {
    clearInterval(timer);
    void context.close();
  };
}
