"""Builds the stand-in model for the browser tests: same inputs and outputs as Moonshine, always answers "hello".

Run with the Python of .tts/venv after changing it. The files it writes are kept in git.
"""

import json
import wave
from pathlib import Path

import numpy as np
import onnx
from onnx import TensorProto as T
from onnx import helper as h
from onnx import numpy_helper as nh

HERE = Path(__file__).parent
VOCAB, HIDDEN, HEADS, LAYERS = 8, 16, 2, 1
START, END, HELLO = 1, 2, 5


def save(name, nodes, inputs, outputs, constants):
    graph = h.make_graph(nodes, name, inputs, outputs, [nh.from_array(np.array(v), k) for k, v in constants.items()])
    model = h.make_model(graph, opset_imports=[h.make_opsetid("", 17)], ir_version=8)
    onnx.checker.check_model(model)
    onnx.save(model, HERE / "onnx" / f"{name}_quantized.onnx")


f32 = lambda name, *shape: h.make_tensor_value_info(name, T.FLOAT, shape)

save(
    "encoder_model",
    [
        h.make_node("ReduceMean", ["input_values"], ["mean"], axes=[1], keepdims=1),
        h.make_node("Unsqueeze", ["mean", "one"], ["mean3"]),
        h.make_node("Expand", ["mean3", "shape"], ["last_hidden_state"]),
    ],
    [f32("input_values", "batch", "samples")],
    [f32("last_hidden_state", "batch", 4, HIDDEN)],
    {"one": np.array([1], np.int64), "shape": np.array([1, 4, HIDDEN], np.int64)},
)

# The row of a token holds the scores of the token after it.
scores = np.full((VOCAB, VOCAB), -10, np.float32)
scores[:, END] = 0
scores[START, HELLO] = 10

past, present, nodes = [], [], [h.make_node("Gather", ["scores", "input_ids"], ["logits"])]
for layer in range(LAYERS):
    for part in ("decoder", "encoder"):
        for kind in ("key", "value"):
            old, new = f"past_key_values.{layer}.{part}.{kind}", f"present.{layer}.{part}.{kind}"
            past.append(f32(old, "batch", HEADS, "past", HIDDEN // HEADS))
            present.append(f32(new, "batch", HEADS, "now", HIDDEN // HEADS))
            nodes.append(h.make_node("Concat", [old, "step"], [new], axis=2))
save(
    "decoder_model_merged",
    nodes,
    [
        h.make_tensor_value_info("input_ids", T.INT64, ("batch", "sequence")),
        f32("encoder_hidden_states", "batch", "frames", HIDDEN),
        *past,
        h.make_tensor_value_info("use_cache_branch", T.BOOL, (1,)),
    ],
    [f32("logits", "batch", "sequence", VOCAB), *present],
    {"scores": scores, "step": np.zeros((1, HEADS, 1, HIDDEN // HEADS), np.float32)},
)

special = {0: "<unk>", 1: "<s>", 2: "</s>"}
added = [{"id": i, "content": c, "single_word": False, "lstrip": False, "rstrip": False, "normalized": False, "special": True} for i, c in special.items()]
files = {
    "config.json": {
        "architectures": ["MoonshineForConditionalGeneration"], "model_type": "moonshine", "is_encoder_decoder": True,
        "bos_token_id": START, "decoder_start_token_id": START, "eos_token_id": END, "vocab_size": VOCAB,
        "hidden_size": HIDDEN, "decoder_num_attention_heads": HEADS, "decoder_num_hidden_layers": LAYERS,
        "decoder_num_key_value_heads": HEADS, "encoder_num_attention_heads": HEADS, "encoder_num_hidden_layers": LAYERS,
        "encoder_num_key_value_heads": HEADS,
    },
    "generation_config.json": {"bos_token_id": START, "decoder_start_token_id": START, "eos_token_id": END},
    "preprocessor_config.json": {"feature_extractor_type": "MoonshineFeatureExtractor", "processor_class": "MoonshineProcessor", "sampling_rate": 16000},
    "tokenizer_config.json": {"tokenizer_class": "PreTrainedTokenizerFast", "bos_token": "<s>", "eos_token": "</s>", "unk_token": "<unk>"},
    "tokenizer.json": {
        "version": "1.0", "truncation": None, "padding": None, "added_tokens": added, "normalizer": None,
        "pre_tokenizer": {"type": "Whitespace"}, "post_processor": None, "decoder": None,
        "model": {"type": "WordLevel", "unk_token": "<unk>", "vocab": {**{c: i for i, c in special.items()}, "hello": HELLO}},
    },
}
for name, content in files.items():
    (HERE / name).write_text(json.dumps(content, indent=1) + "\n", encoding="utf8")

# What the pretend microphone hears: quiet, a voice-like hum, quiet. Chrome plays it in a loop.
rate = 16000
t = np.arange(int(rate * 0.7)) / rate
hum = sum(np.sin(2 * np.pi * 180 * k * t) / k for k in range(1, 6)) * 0.2
sound = np.concatenate([np.zeros(rate), hum, np.zeros(rate * 3)])
with wave.open(str(HERE / "voice.wav"), "wb") as out:
    out.setnchannels(1)
    out.setsampwidth(2)
    out.setframerate(rate)
    out.writeframes((sound * 32767 * 0.8).astype("<i2").tobytes())
