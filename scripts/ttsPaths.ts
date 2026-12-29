import { existsSync } from 'node:fs';
import { join } from 'node:path';

const HOME = join(import.meta.dirname, '../.tts');

export const VENV_DIR = join(HOME, 'venv');
export const MODEL_DIR = join(HOME, 'model');
export const PYTHON = join(VENV_DIR, process.platform === 'win32' ? 'Scripts/python.exe' : 'bin/python');

/** The setup writes this file last. */
export const INSTALLED_MARK = join(HOME, 'installed');
export const voicesInstalled = () => existsSync(INSTALLED_MARK);
