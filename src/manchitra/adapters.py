"""Model adapters: one vector per prompt per layer, read at the last token of the prompt.

- HFAdapter: standard Hugging Face path with `output_hidden_states=True` (layer 0 = embeddings).
- HookAdapter: forward hooks on each decoder block, for custom code that does not return
  hidden states. Layers 1..n only, and layer n is the raw block output (before any final norm).
- FakeAdapter: deterministic vectors from a hash of prompt and layer, for tests.

Prompts are right padded and no end token is appended, so the last real token is the end of the
place name. torch and transformers are imported lazily: the CPU side never needs them.
"""

from __future__ import annotations

import hashlib
from collections.abc import Sequence
from typing import TYPE_CHECKING, Any, Protocol

import numpy as np
import numpy.typing as npt

from manchitra.config import ModelSpec

if TYPE_CHECKING:
    import torch

F32 = npt.NDArray[np.float32]


class ModelAdapter(Protocol):
    n_layers: int
    d_model: int

    def encode(self, prompts: Sequence[str], layers: Sequence[int]) -> dict[int, F32]: ...


def last_token_index(attention_mask: torch.Tensor) -> torch.Tensor:
    """Index of the last real token per row of a right-padded attention mask."""
    import torch

    m = attention_mask.to(torch.long)
    if m.ndim != 2:
        raise ValueError("attention mask must be 2-D")
    if bool((m[:, 0] == 0).any()):
        raise ValueError("a row starts with padding; prompts must be right padded")
    lengths = m.sum(dim=1)
    expected = torch.arange(m.shape[1], device=m.device).unsqueeze(0) < lengths.unsqueeze(1)
    if not torch.equal(m.bool(), expected):
        raise ValueError("attention mask is not right padded")
    idx = lengths - 1
    if bool((idx == 0).any()):
        raise ValueError("the last token sits at position 0; the name would be the whole input")
    return idx


class FakeAdapter:
    """Vectors in [-1, 1] derived from a hash of (layer, prompt)."""

    def __init__(self, n_layers: int, d_model: int) -> None:
        self.n_layers = n_layers
        self.d_model = d_model

    def _vector(self, prompt: str, layer: int) -> F32:
        digest = hashlib.sha256(f"{layer}|{prompt}".encode()).digest()
        rng = np.random.default_rng(int.from_bytes(digest[:8], "little"))
        return rng.uniform(-1.0, 1.0, self.d_model).astype(np.float32)

    def encode(self, prompts: Sequence[str], layers: Sequence[int]) -> dict[int, F32]:
        return {
            layer: np.stack([self._vector(p, layer) for p in prompts]).astype(np.float32)
            for layer in layers
        }


def _compute_dtype() -> torch.dtype:
    import torch

    if not torch.cuda.is_available():
        return torch.float32
    return torch.bfloat16 if torch.cuda.is_bf16_supported() else torch.float16


def _load(spec: ModelSpec, token: str | None) -> tuple[Any, Any, torch.dtype]:
    """Tokenizer, model and compute dtype for a spec (4-bit through bitsandbytes if asked)."""
    import torch
    from transformers import AutoConfig, AutoModelForCausalLM, AutoTokenizer, BitsAndBytesConfig

    common: dict[str, Any] = {
        "revision": spec.revision,
        "token": token,
        "trust_remote_code": spec.trust_remote_code,
    }
    tokenizer = AutoTokenizer.from_pretrained(spec.repo_id, **common)
    tokenizer.padding_side = "right"
    if tokenizer.pad_token is None:
        tokenizer.pad_token = tokenizer.eos_token

    dtype = _compute_dtype()
    kwargs: dict[str, Any] = {**common, "dtype": dtype}
    if torch.cuda.is_available():
        kwargs["device_map"] = "auto"
    if spec.quant == "4bit":
        kwargs["quantization_config"] = BitsAndBytesConfig(  # type: ignore[no-untyped-call]
            load_in_4bit=True, bnb_4bit_quant_type="nf4", bnb_4bit_compute_dtype=dtype
        )
    config = AutoConfig.from_pretrained(spec.repo_id, **common)
    if hasattr(config, "text_config"):  # image-text checkpoint used for text only
        from transformers import AutoModelForImageTextToText

        model = AutoModelForImageTextToText.from_pretrained(spec.repo_id, **kwargs)
    else:
        model = AutoModelForCausalLM.from_pretrained(spec.repo_id, **kwargs)
    model.eval()  # type: ignore[no-untyped-call]
    return tokenizer, model, dtype


def _text_config(model: Any) -> Any:
    cfg = model.config
    return getattr(cfg, "text_config", None) or cfg


class HFAdapter:
    """Hidden states through `output_hidden_states=True`."""

    def __init__(self, spec: ModelSpec, *, token: str | None = None) -> None:
        self.spec = spec
        self.tokenizer, self.model, self.dtype = _load(spec, token)
        cfg = _text_config(self.model)
        self.n_layers = int(cfg.num_hidden_layers)
        self.d_model = int(cfg.hidden_size)
        self._checked = False

    @property
    def has_start_token(self) -> bool:
        """True when the tokenizer puts a start token before the text (needed for prompt P0)."""
        bos = self.tokenizer.bos_token_id
        ids = self.tokenizer("Balasore")["input_ids"]
        return bos is not None and len(ids) > 0 and ids[0] == bos

    def _tokenize(self, prompts: Sequence[str]) -> tuple[torch.Tensor, torch.Tensor, torch.Tensor]:
        enc = self.tokenizer(list(prompts), return_tensors="pt", padding=True)
        idx = last_token_index(enc["attention_mask"])
        if not self._checked:
            check_last_tokens(self.tokenizer, prompts, enc["input_ids"], idx)
            self._checked = True
        return enc["input_ids"], enc["attention_mask"], idx

    def encode(self, prompts: Sequence[str], layers: Sequence[int]) -> dict[int, F32]:
        import torch

        input_ids, mask, idx = self._tokenize(prompts)
        device = self.model.get_input_embeddings().weight.device
        with torch.inference_mode():
            out = self.model(
                input_ids=input_ids.to(device),
                attention_mask=mask.to(device),
                output_hidden_states=True,
                use_cache=False,
            )
        rows = torch.arange(len(prompts))
        result: dict[int, F32] = {}
        for layer in layers:
            h = out.hidden_states[layer]
            vec = h[rows.to(h.device), idx.to(h.device)].float().cpu().numpy()
            result[layer] = np.asarray(vec, dtype=np.float32)
        return result


def check_last_tokens(
    tokenizer: Any, prompts: Sequence[str], input_ids: torch.Tensor, idx: torch.Tensor
) -> None:
    """Raise unless each prompt's last token is the end of its place name."""
    for i, prompt in enumerate(prompts):
        piece = tokenizer.decode([int(input_ids[i, int(idx[i])])]).strip()
        if not piece or not prompt.endswith(piece):
            raise ValueError(
                f"last token {piece!r} is not the end of the prompt {prompt!r}; "
                "is an end token being appended?"
            )


def _find_blocks(model: Any, n_layers: int) -> Any:
    """The ModuleList of decoder blocks: the first one with n_layers entries."""
    import torch

    for module in model.modules():
        if isinstance(module, torch.nn.ModuleList) and len(module) == n_layers:
            return module
    raise ValueError("could not find the decoder blocks")


class HookAdapter(HFAdapter):
    """Block outputs captured by forward hooks; layers 1..n."""

    def encode(self, prompts: Sequence[str], layers: Sequence[int]) -> dict[int, F32]:
        import torch

        if any(layer < 1 or layer > self.n_layers for layer in layers):
            raise ValueError(f"HookAdapter reads layers 1..{self.n_layers} only")
        input_ids, mask, idx = self._tokenize(prompts)
        blocks = _find_blocks(self.model, self.n_layers)
        captured: dict[int, torch.Tensor] = {}
        handles = []
        for layer in layers:

            def hook(_m: Any, _inp: Any, output: Any, layer: int = layer) -> None:
                captured[layer] = output[0] if isinstance(output, tuple) else output

            handles.append(blocks[layer - 1].register_forward_hook(hook))
        try:
            device = self.model.get_input_embeddings().weight.device
            with torch.inference_mode():
                self.model(
                    input_ids=input_ids.to(device), attention_mask=mask.to(device), use_cache=False
                )
        finally:
            for h in handles:
                h.remove()
        rows = torch.arange(len(prompts))
        result: dict[int, F32] = {}
        for layer in layers:
            h = captured[layer]
            vec = h[rows.to(h.device), idx.to(h.device)].float().cpu().numpy()
            result[layer] = np.asarray(vec, dtype=np.float32)
        return result
