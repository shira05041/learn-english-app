/**
 * Records every spoken line of the game into public/audio with BlueTTS, which runs on this computer.
 * Only new or changed lines are recorded. Needs "npm run setup-voices" once.
 *
 *   --dry-run        list what would be recorded
 *   --only=<text>    only the lines whose key contains the text, to try a voice
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join, sep } from 'node:path';
import type { AudioManifest } from '../src/audio/audioManager';
import { allClips, type Clip } from '../src/core/audioClips';
import { loadMissions } from './loadMissions';
import { MODEL_DIR, PYTHON, voicesInstalled } from './ttsPaths';

const OUT = join(import.meta.dirname, '../public/audio');
const MANIFEST = join(OUT, 'manifest.json');
/** Changing a voice records its lines again. The names are files in .tts/model/voices. */
const VOICES = {
  npc: { voice: 'jonathan', lang: 'en', speed: 0.9 },
  narrator: { voice: 'noa', lang: 'he', speed: 0.95 },
};
const SLOW_SPEED = 0.6;

const settings = (clip: Clip) => ({ ...VOICES[clip.voice], ...(clip.slow ? { speed: SLOW_SPEED } : {}) });
const voiceTag = (clip: Clip) => Object.values(settings(clip)).join(' ');

/** Start of each word. The model does not report it, so it is estimated from the length of the words. */
function wordStarts(text: string, durationMs: number): number[] {
  const words = text.split(/\s+/);
  const total = words.reduce((sum, word) => sum + word.length + 1, 0);
  let before = 0;
  return words.map((word) => {
    const start = Math.round((before / total) * durationMs);
    before += word.length + 1;
    return start;
  });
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
const only = process.argv.find((argument) => argument.startsWith('--only='))?.slice('--only='.length);
const pending = clips.filter((clip) => {
  if (only && !clip.key.includes(only)) return false;
  const entry = manifest[clip.key];
  return entry?.text !== clip.text || entry.voice !== voiceTag(clip) || !existsSync(join(OUT, `${clip.key}.mp3`));
});
console.log(`${clips.length} lines, ${pending.length} to record`);
if (process.argv.includes('--dry-run')) {
  pending.forEach((clip) => console.log(`${clip.key}: ${clip.text}`));
  process.exit(0);
}

if (pending.length > 0) {
  if (!voicesInstalled()) {
    console.error('The voices are not installed. Run "npm run setup-voices".');
    process.exit(1);
  }
  const jobs = pending.map((clip) => ({ key: clip.key, text: clip.text, ...settings(clip) }));
  const { status, stdout } = spawnSync(PYTHON, [join(import.meta.dirname, 'synthesize.py'), MODEL_DIR, OUT], {
    input: JSON.stringify(jobs),
    encoding: 'utf8',
    env: { ...process.env, PYTHONUTF8: '1' },
    stdio: ['pipe', 'pipe', 'inherit'],
  });
  // Lines recorded before a failure are kept, so the next run continues from there.
  const byKey = new Map(pending.map((clip) => [clip.key, clip]));
  for (const line of (stdout ?? '').split('\n').filter((text) => text.startsWith('{'))) {
    const { key, ms } = JSON.parse(line) as { key: string; ms: number };
    const clip = byKey.get(key)!;
    manifest[key] = { text: clip.text, voice: voiceTag(clip), words: wordStarts(clip.text, ms) };
    console.log(`✓ ${key}`);
  }
  save(manifest);
  if (status !== 0) process.exit(1);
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
