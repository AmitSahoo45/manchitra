"""Prompt templates, model specs and constants.

Revisions are the Hugging Face commit SHAs checked on 14 Dec 2026 (IST).
Stretch models Sarvam-30B and EKA-1 are cut.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal

TEMPLATES: dict[str, str] = {
    "P0": "{name}",
    "P1": "In India, there is a place called {name}",
}


def render(template_key: str, name: str) -> str:
    """Fill a template. The place name must be the final characters of the prompt."""
    prompt = TEMPLATES[template_key].format(name=name)
    if not prompt.endswith(name):
        raise ValueError(f"template {template_key!r} does not end with the place name")
    return prompt


Family = Literal["indian", "global"]
Quant = Literal["4bit", "fp16", "bf16"]
AdapterKind = Literal["hf", "hook"]


@dataclass(frozen=True)
class ModelSpec:
    key: str
    repo_id: str
    revision: str
    family: Family
    params_b: float
    quant: Quant
    adapter: AdapterKind = "hf"
    trust_remote_code: bool = False
    note: str = ""  # shown beside the model's numbers; a licence limit, if any


_SPECS = (
    ModelSpec("llama31-8b", "meta-llama/Llama-3.1-8B",
              "d04e592bb4f6aa9cfee91e2e20afa771667e1d4b", "global", 8.03, "4bit"),
    ModelSpec("qwen3-8b", "Qwen/Qwen3-8B-Base",
              "49e3418fbbbca6ecbdf9608b4d22e5a407081db4", "global", 8.19, "4bit"),
    ModelSpec("sarvam-m", "sarvamai/sarvam-m",
              "01534a53c46f2788e392dbb3d994e0fa8f04d3fd", "indian", 23.57, "4bit"),
    ModelSpec("mistral-small-24b-base", "mistralai/Mistral-Small-3.1-24B-Base-2503",
              "ba6496e3dce1d0bdc93848804b1d4b9d5f3c57bc", "global", 24.0, "4bit"),
    ModelSpec("sarvam-1", "sarvamai/sarvam-1",
              "e9607337286ddf496d4a2562b194e489dcf3feea", "indian", 2.53, "bf16",
              note="Research use only (Sarvam AI Research License)"),
    ModelSpec("qwen3-1.7b", "Qwen/Qwen3-1.7B-Base",
              "ea980cb0a6c2ae4b936e82123acc929f1cec04c1", "global", 1.72, "bf16"),
    ModelSpec("llama32-3b", "meta-llama/Llama-3.2-3B",
              "13afe5124825b4f3751f836b40dafda64c1ed062", "global", 3.21, "bf16"),
)  # fmt: skip
MODELS: dict[str, ModelSpec] = {s.key: s for s in _SPECS}
