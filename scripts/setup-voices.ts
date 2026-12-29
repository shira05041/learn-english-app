/**
 * Installs BlueTTS (MIT license) and its voices into .tts, about 2 GB. Used only to record the
 * game's lines on this computer; nothing of it is published. Needs Python 3.12 or newer.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, writeFileSync } from 'node:fs';
import { INSTALLED_MARK, MODEL_DIR, PYTHON, VENV_DIR } from './ttsPaths';

const MODEL = 'notmax123/BlueV3-onnx';
const REVISION = 'e9fbcd90b01e0f265c176ce00533bb14fc329944';
const DOWNLOAD = `
import sys
from huggingface_hub import snapshot_download
snapshot_download("${MODEL}", revision="${REVISION}", local_dir=sys.argv[1], max_workers=4,
    allow_patterns=["onnx/*", "voices/*", "frontend/renikud/*", "frontend/polyg2p_data/*", "LICENSE*", "README.md"],
    # The game speaks only Hebrew and English. NetFree blocks some of the Russian dictionaries.
    ignore_patterns=["frontend/polyg2p_data/ru_*"])
`;

function run(command: string, ...args: string[]): void {
  const { status, error } = spawnSync(command, args, { stdio: 'inherit' });
  if (status === 0) return;
  console.error(error?.message ?? `${command} failed`);
  console.error('If the message mentions 418 or NetFree, ask NetFree to open the address and run this again.');
  process.exit(1);
}

if (!existsSync(PYTHON)) {
  if (process.platform === 'win32') run('py', '-3', '-m', 'venv', VENV_DIR);
  else run('python3', '-m', 'venv', VENV_DIR);
}
run(PYTHON, '-m', 'pip', 'install', '-q', 'blue-onnx[hebrew]==3.1.0');
run(PYTHON, '-c', DOWNLOAD, MODEL_DIR);
writeFileSync(INSTALLED_MARK, REVISION);
console.log('The voices are installed. Run "npm run generate-audio".');
