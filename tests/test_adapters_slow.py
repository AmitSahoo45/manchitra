"""Real-model checks, run by hand: uv run pytest -m slow.

Weights come from small random-initialised GPT-2 and Llama models built locally (the weight
host is blocked in the cloud session); the tokenizer is sshleifer/tiny-gpt2's, cached once from
huggingface.co. The adapters run the real transformers forward pass and tokenizer.
"""

from pathlib import Path

import numpy as np
import pytest

from manchitra.config import ModelSpec, render

pytestmark = pytest.mark.slow

TOKENIZER = ("sshleifer/tiny-gpt2", "5f91d94bd9cd7190a9f3216ff93cd1dd95f2c7be")
NAMES = ["Balasore", "Bhubaneswar", "Ka", "Jajpur Road", "Thiruvananthapuram"]


def _cos(a: np.ndarray, b: np.ndarray) -> np.ndarray:
    return np.sum(a * b, axis=1) / (np.linalg.norm(a, axis=1) * np.linalg.norm(b, axis=1))


@pytest.fixture(scope="module", params=["gpt2", "llama"])
def tiny_spec(
    request: pytest.FixtureRequest, tmp_path_factory: pytest.TempPathFactory
) -> ModelSpec:
    import torch
    from transformers import (
        AutoTokenizer,
        GPT2Config,
        GPT2LMHeadModel,
        LlamaConfig,
        LlamaForCausalLM,
    )

    torch.manual_seed(0)
    tok = AutoTokenizer.from_pretrained(TOKENIZER[0], revision=TOKENIZER[1])
    if request.param == "gpt2":
        model = GPT2LMHeadModel(GPT2Config(vocab_size=len(tok), n_layer=3, n_embd=32, n_head=4))
    else:
        model = LlamaForCausalLM(
            LlamaConfig(
                vocab_size=len(tok),
                hidden_size=32,
                intermediate_size=64,
                num_hidden_layers=3,
                num_attention_heads=4,
                num_key_value_heads=2,
                bos_token_id=tok.bos_token_id,
                eos_token_id=tok.eos_token_id,
            )
        )
    out: Path = tmp_path_factory.mktemp(request.param)
    tok.save_pretrained(out)
    model.save_pretrained(out)
    return ModelSpec(f"tiny-{request.param}", str(out), "0" * 40, "global", 0.0, "fp16")


def test_batched_equals_one_by_one(tiny_spec: ModelSpec) -> None:
    from manchitra.adapters import HFAdapter

    adapter = HFAdapter(tiny_spec)
    prompts = [render("P1", n) for n in NAMES]
    layers = list(range(adapter.n_layers + 1))
    batched = adapter.encode(prompts, layers)
    assert all(v.shape == (len(prompts), adapter.d_model) for v in batched.values())
    for i, p in enumerate(prompts):
        single = adapter.encode([p], layers)
        for layer in layers:
            assert _cos(batched[layer][i : i + 1], single[layer]) > 0.999


def test_hooks_match_hidden_states(tiny_spec: ModelSpec) -> None:
    from manchitra.adapters import HFAdapter, HookAdapter

    prompts = [render("P1", n) for n in NAMES]
    hf, hook = HFAdapter(tiny_spec), HookAdapter(tiny_spec)
    layers = list(range(1, hf.n_layers))  # layer n differs by the final norm
    a, b = hf.encode(prompts, layers), hook.encode(prompts, layers)
    for layer in layers:
        assert (_cos(a[layer], b[layer]) > 0.999).all()


def test_an_appended_end_token_is_caught(tiny_spec: ModelSpec) -> None:
    import torch

    from manchitra.adapters import HFAdapter, check_last_tokens

    tok = HFAdapter(tiny_spec).tokenizer
    prompt = render("P1", "Balasore")
    ids = [*tok([prompt])["input_ids"][0], tok.eos_token_id]  # as if the tokenizer appended it
    with pytest.raises(ValueError, match="end of the prompt"):
        check_last_tokens(tok, [prompt], torch.tensor([ids]), torch.tensor([len(ids) - 1]))
    check_last_tokens(tok, [prompt], torch.tensor([ids[:-1]]), torch.tensor([len(ids) - 2]))
