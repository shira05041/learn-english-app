"""Speaks the lines given as JSON on standard input. Called by generate-audio.ts.

Usage: synthesize.py <model folder> <output folder>
Writes one MP3 per line and reports each as {"key": ..., "ms": ...}.
"""

import json
import sys
from pathlib import Path

import numpy as np
import soundfile as sf
from blue_onnx import BlueTTS

SILENCE = 0.01
MARGIN_SECONDS = 0.08


def trim(samples, rate):
    """Cuts the silence at both ends, so the game answers without a delay."""
    loud = np.flatnonzero(np.abs(samples) > SILENCE)
    if loud.size == 0:
        raise ValueError("the recording is silent")
    margin = int(rate * MARGIN_SECONDS)
    return samples[max(0, loud[0] - margin) : loud[-1] + margin]


def main():
    model, out = Path(sys.argv[1]), Path(sys.argv[2])
    voices = {}
    for job in json.load(sys.stdin):
        name = job["voice"]
        if name not in voices:
            voices[name] = BlueTTS(onnx_dir=str(model / "onnx"), style_json=str(model / "voices" / f"{name}.json"))
        samples, rate = voices[name].synthesize(job["text"], lang=job["lang"], speed=job["speed"])
        samples = trim(np.asarray(samples, dtype=np.float32).squeeze(), rate)
        target = out / f"{job['key']}.mp3"
        target.parent.mkdir(parents=True, exist_ok=True)
        sf.write(target, samples, rate, format="MP3")
        print(json.dumps({"key": job["key"], "ms": round(len(samples) / rate * 1000)}), flush=True)


main()
