/**
 * Downloads the Moonshine speech recognition model (MIT license, about 32 MB) into public/models,
 * so the game serves it itself and the child's voice stays on the device.
 */
import { existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';

const SOURCE = 'https://huggingface.co/onnx-community/moonshine-tiny-ONNX/resolve/a6da1241cd305dcd64eab1edbd615f2bb9aabb95';
const OUT = join(import.meta.dirname, '../public/models/moonshine-tiny');
// config.json is last: the game takes its presence to mean that the model is complete.
const FILES = [
  'generation_config.json',
  'preprocessor_config.json',
  'tokenizer.json',
  'tokenizer_config.json',
  'onnx/encoder_model_quantized.onnx',
  'onnx/decoder_model_merged_quantized.onnx',
  'config.json',
];

for (const file of FILES) {
  const target = join(OUT, file);
  if (existsSync(target)) {
    console.log(`= ${file}`);
    continue;
  }
  const response = await fetch(`${SOURCE}/${file}`);
  if (!response.ok) {
    const netfree = response.status === 418;
    console.error(`✗ ${file}: ${response.status} ${response.statusText}`);
    if (netfree) console.error(`NetFree blocks this file. Ask NetFree to open it, then run this again:\n${SOURCE}/${file}`);
    process.exit(1);
  }
  mkdirSync(dirname(target), { recursive: true });
  // Written under another name first, so an interrupted download is not taken for a whole file.
  writeFileSync(`${target}.part`, Buffer.from(await response.arrayBuffer()));
  renameSync(`${target}.part`, target);
  console.log(`✓ ${file}`);
}
console.log('The speech model is installed.');
