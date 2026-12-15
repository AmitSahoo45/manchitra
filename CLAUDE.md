# manchitra: working rules

Python package `manchitra` and a static site. Glossary: `CONTEXT.md`. Decisions: `docs/adr/`.
Private planning notes live in `docs/india-llm-map-*.md` and are kept out of git.
Build ledger (task status, rulings, next step): `docs/ledger.md`.

## Rules

| # | Rule |
|---|---|
| R1 | Dots only. No border, coastline, state line, base map or map tiles. No map library in the site. |
| R2 | Describe a decoded position by distance and direction only. Never by country or territory name. |
| R3 | Show every accuracy number beside the spelling-only baseline from the same test split. |
| R4 | A model that needs `trust_remote_code` runs only on Colab or Kaggle, with a read-only Hugging Face token and a pinned revision. |
| R5 | No secrets in the repo. |
| R6 | Push results off the cloud machine as they are produced. |
| R7 | All times in IST. |
| R8 | No political angle. No comment on disputed territory. |
| R9 | Claude builds and runs. The owner decides, accepts licences, creates accounts, makes things public and posts. |

## Commands

```
uv sync                                  # CPU environment
uv run pytest -q                         # tests (slow tests: -m slow)
uv run ruff check .                      # lint
uv run ruff format --check .             # format
uv run mypy --strict src                 # types
python scripts/check_no_map_lib.py site  # R1 guardrail
```

## Conventions

- Type hints everywhere; `mypy --strict` clean on `src/`.
- Prompts are plain text; the place name is the final characters of the prompt.
- Headline split is `block` (0.5 degree cells, 5 folds). Layers are chosen on `dev` only.
- Every seed is 0. Ridge strengths `numpy.logspace(0, 6, 13)`; the spelling floor's ridge uses `numpy.logspace(-4, 6, 21)`.

## Git and commits

- Do not add `Co-Authored-By` trailers, Claude attribution, or session URLs to git commits or pull requests.
