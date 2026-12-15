# Licences of the models and data used

Read on 15 Dec 2026 (IST), at the revisions pinned in `src/manchitra/config.py`.
Lines marked *Reading* are this project's interpretation, not legal advice.

## Models

| Key | Repository | Revision | Licence | Text read |
|---|---|---|---|---|
| `qwen3-8b` | `Qwen/Qwen3-8B-Base` | `49e3418` | Apache 2.0 | Model card field `license: apache-2.0`; the revision has no licence file |
| `qwen3-1.7b` | `Qwen/Qwen3-1.7B-Base` | `ea980cb` | Apache 2.0 | `LICENSE` at the revision |
| `sarvam-m` | `sarvamai/sarvam-m` | `01534a5` | Apache 2.0 | `LICENSE.txt` at the revision |
| `mistral-small-24b-base` | `mistralai/Mistral-Small-3.1-24B-Base-2503` | `ba6496e` | Apache 2.0 | Model card field `license: apache-2.0`; the revision has no licence file |
| `sarvam-1` | `sarvamai/sarvam-1` | `e960733` | Sarvam AI Research License (non-commercial) | `LICENSE.md` at the revision |
| `llama31-8b` | `meta-llama/Llama-3.1-8B` | `d04e592` | Llama 3.1 Community License | Gated on Hugging Face; text read from `meta-llama/llama-models` on GitHub, `models/llama3_1/LICENSE` and `USE_POLICY.md` (commit `0e0b8c5`) |
| `llama32-3b` | `meta-llama/Llama-3.2-3B` | `13afe51` | Llama 3.2 Community License | As above, `models/llama3_2/` |

The release holds no model weights and no probe weights. It holds code, result tables, the site
and per-place predictions.

## Duties

### Apache 2.0: `qwen3-8b`, `qwen3-1.7b`, `sarvam-m`, `mistral-small-24b-base`

- Section 4 (redistribution) applies to copies of the Work or Derivative Works. The release holds
  neither, so no licence copy or NOTICE file is owed.
- Section 6 grants no trademark rights. Model names appear only to say which model was read.
- Credit anyway: repository and revision in the README; the site names each model.

### Llama 3.1 and 3.2 Community Licenses: `llama31-8b`, `llama32-3b`

Applies to `llama31-8b` and `llama32-3b`, which both ran on 15 Dec 2026.

- Acceptance: by the owner, through the gated access request on Hugging Face (granted).
- Section 1.b.i: anyone who distributes Llama Materials, or a product that contains them, must
  ship a copy of the agreement and display "Built with Llama". *Reading:* the release contains
  no Llama Materials, so this is not strictly owed. Llama results ship, so the README, the
  dataset card and the site credits say "Built with Llama" and link the licence anyway.
- Section 1.b.i, last sentence: an AI model trained on Llama outputs or results, if distributed,
  must have a name that starts with "Llama". The probes are trained on Llama activations and are
  not released. If one ever is, its name starts with "Llama".
- Section 1.b.iv: use follows the Acceptable Use Policy. Reading activations for place names is
  within it.
- Section 5.a: the name is used only to describe the model.

### Sarvam AI Research License: `sarvam-1`

Accepted by the owner on 15 Dec 2026, for non-commercial research use only. Acceptance is by
use (section 1.2), so the model ran only after that.

- The model, its Derivatives and its Outputs may be used only for non-commercial Research
  Purposes (sections 2.1, 2.4, 3.2). Research Purposes exclude use in an employer's daily work
  or in any activity meant to earn revenue (section 9).
- *Reading:* a probe trained on sarvam-1 activations is a work based on the model, so it is
  treated as a Derivative (section 4.3), and its per-place predictions fall under the section 3
  limits (section 4.2).
- Release: sarvam-1 per-place predictions do not go into the CC BY 4.0 dataset, because CC BY
  allows commercial use. `manchitra dataset`, which builds the dataset folder, leaves out the
  dots of every model with a note. Where they are published (the site's `pred/sarvam-1.bin`,
  the repository's `results/oof/sarvam-1__*.parquet`), they are marked "non-commercial
  research use only, under the Sarvam AI Research License" by this file and the note.
- Site and README: sarvam-1 numbers carry the note "Research use only (Sarvam AI Research
  License)" (`note` in `src/manchitra/config.py`, carried into `models.json`). *Reading:* summary
  numbers (medians, gains) are research results, reported like any other model's.
- Site: the page draws sarvam-1's per-place positions from `pred/sarvam-1.bin`, a separate file
  that the CC BY 4.0 dataset leaves out; the page shows the note beside the model.
- Section 3.1: no claim or hint that Sarvam AI endorses this work.
- Section 2.3: a probe, if ever distributed, must say it was made from sarvam-1, and its terms
  must not conflict with the licence. None is planned.

## Data

- GeoNames (place names and positions): CC BY 4.0. Credit "GeoNames (geonames.org), CC BY 4.0"
  in the README, on the site and in the dataset card, and say that the main set and the splits
  are derived from it.

## What ships under which licence

| Part | Licence |
|---|---|
| Code | MIT (`LICENSE`) |
| Result tables, site data and the predictions dataset, all models except `sarvam-1` | CC BY 4.0 (planned; the owner decides at release) |
| `sarvam-1` per-place predictions: `pred/sarvam-1.bin` on the site, `results/oof/sarvam-1__*.parquet` in the repository | Sarvam AI Research License terms, non-commercial research use only; not in the CC BY 4.0 dataset |
