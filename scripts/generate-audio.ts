/**
 * Records every spoken line of the game with Azure text to speech into public/audio.
 * Only new or changed lines are sent. Needs AZURE_SPEECH_KEY and AZURE_SPEECH_REGION in .env.
 */
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, sep } from 'node:path';
import * as sdk from 'microsoft-cognitiveservices-speech-sdk';
import type { AudioManifest } from '../src/audio/audioManager';
import { allClips, type Clip } from '../src/core/audioClips';
import { loadMissions } from './loadMissions';

const OUT = join(import.meta.dirname, '../public/audio');
const MANIFEST = join(OUT, 'manifest.json');
const VOICES = {
  npc: { name: 'en-US-GuyNeural', lang: 'en-US', rate: '-8%', pitch: '-6%' },
  narrator: { name: 'he-IL-HilaNeural', lang: 'he-IL', rate: '-5%', pitch: '+0%' },
};
const SLOW_RATE = '-40%';

function voiceTag(clip: Clip): string {
  const voice = VOICES[clip.voice];
  return [voice.name, clip.slow ? SLOW_RATE : voice.rate, voice.pitch].join(' ');
}

function ssml(clip: Clip): string {
  const voice = VOICES[clip.voice];
  const escaped = clip.text.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  return `<speak version="1.0" xmlns="http://www.w3.org/2001/10/synthesis" xml:lang="${voice.lang}"><voice name="${voice.name}"><prosody rate="${clip.slow ? SLOW_RATE : voice.rate}" pitch="${voice.pitch}">${escaped}</prosody></voice></speak>`;
}

function synthesize(config: sdk.SpeechConfig, clip: Clip): Promise<{ audio: Buffer; words: number[] }> {
  // A null audio config keeps the result in memory instead of playing it.
  const synthesizer = new sdk.SpeechSynthesizer(config, null as unknown as sdk.AudioConfig);
  const words: number[] = [];
  synthesizer.wordBoundary = (_, event) => {
    if (event.boundaryType === sdk.SpeechSynthesisBoundaryType.Word) words.push(Math.round(event.audioOffset / 10_000));
  };
  return new Promise<{ audio: Buffer; words: number[] }>((resolve, reject) => {
    synthesizer.speakSsmlAsync(
      ssml(clip),
      (result) => {
        if (result.reason === sdk.ResultReason.SynthesizingAudioCompleted) {
          resolve({ audio: Buffer.from(result.audioData), words });
        } else reject(new Error(result.errorDetails || 'synthesis was cancelled'));
      },
      (error) => reject(new Error(error)),
    );
  }).finally(() => synthesizer.close());
}

function save(manifest: AudioManifest): void {
  mkdirSync(OUT, { recursive: true });
  const sorted = Object.fromEntries(Object.entries(manifest).sort(([a], [b]) => (a < b ? -1 : 1)));
  writeFileSync(MANIFEST, `${JSON.stringify(sorted, null, 1)}\n`);
}

const { missions, problems } = loadMissions();
if (problems.length > 0) {
  console.error('The mission files have problems. Run "npm run validate-content".');
  process.exit(1);
}

const clips = allClips(missions);
const manifest: AudioManifest = existsSync(MANIFEST) ? (JSON.parse(readFileSync(MANIFEST, 'utf8')) as AudioManifest) : {};
const pending = clips.filter((clip) => {
  const entry = manifest[clip.key];
  return entry?.text !== clip.text || entry.voice !== voiceTag(clip) || !existsSync(join(OUT, `${clip.key}.mp3`));
});
console.log(`${clips.length} lines, ${pending.length} to record`);
if (process.argv.includes('--dry-run')) {
  pending.forEach((clip) => console.log(`${clip.key}: ${clip.text}`));
  process.exit(0);
}

if (pending.length > 0) {
  const { AZURE_SPEECH_KEY: key, AZURE_SPEECH_REGION: region } = process.env;
  if (!key || !region) {
    console.error('Set AZURE_SPEECH_KEY and AZURE_SPEECH_REGION in .env (see .env.example).');
    process.exit(1);
  }
  const config = sdk.SpeechConfig.fromSubscription(key, region);
  config.speechSynthesisOutputFormat = sdk.SpeechSynthesisOutputFormat.Audio24Khz48KBitRateMonoMp3;
  // One at a time: the free tier limits how many requests may be made per minute.
  for (const clip of pending) {
    const { audio, words } = await synthesize(config, clip);
    const file = join(OUT, `${clip.key}.mp3`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, audio);
    manifest[clip.key] = { text: clip.text, voice: voiceTag(clip), words };
    // Saved after each line, so an interrupted run continues where it stopped.
    save(manifest);
    console.log(`✓ ${clip.key}`);
  }
}

// Remove recordings this script made for lines that no longer exist.
const wanted = new Set(clips.map((clip) => clip.key));
const recorded = existsSync(OUT)
  ? readdirSync(OUT, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith('.mp3'))
  : [];
for (const file of recorded) {
  const key = file.split(sep).join('/').replace(/\.mp3$/, '');
  if (!wanted.has(key) && manifest[key]) rmSync(join(OUT, file));
}
save(Object.fromEntries(Object.entries(manifest).filter(([key]) => wanted.has(key))));
