| Run (IST) | Model | Stage | GPU | Minutes | Note |
|---|---|---|---|---|---|
| 20261214-2215 | qwen3-8b | pilot dev, all layers | NVIDIA L4 | 4 | fallback: no access to llama31-8b |
| 20261214-2215 | qwen3-8b | pilot eval, chosen layer and neighbours | NVIDIA L4 | 2 | fallback: no access to llama31-8b |
| 20261214-2215 | sarvam-m | G2 load test | NVIDIA L4 | 6 | ok |

## Task 8 full runs

Units used: the balance before colab new minus the balance after colab stop, account-wide;
Colab can count a few minutes late.

| Run (IST) | Model | Revision | GPU | Quant | Minutes | Units used | Note |
|---|---|---|---|---|---|---|---|
| 20261215-0220 | qwen3-8b | 49e3418fbbbc | NVIDIA L4 | 4bit | 70 | 3.04 | ok; code 48dbb26 |
| 20261215-0331 | sarvam-m | 01534a53c46f | NVIDIA L4 | 4bit | 93 | 4.18 | ok; code c0be439 |
| 20261215-0504 | mistral-small-24b-base | ba6496e3dce1 | NVIDIA L4 | 4bit | 98 | 4.23 | ok; code 44da236 |
| 20261215-0643 | qwen3-1.7b | ea980cb0a6c2 | NVIDIA L4 | bf16 | 35 | 1.78 | ok; code 3fb0714 |
| 20261215-0722 | sarvam-1 | e9607337286d | NVIDIA L4 | bf16 | 36 | 1.56 | ok; code 2bb0b9a |
| 20261215-1037 | llama31-8b | d04e592bb4f6 | L4 | 4bit | 0 | 0.00 | FAILED: colab new failed (exit code 1); a machine may still appear: run colab sessions |
| 20261215-1057 | llama31-8b | d04e592bb4f6 | NVIDIA L4 | 4bit | 63 | 2.71 | ok; code a39884d |
| 20261215-1201 | llama32-3b | 13afe5124825 | L4 | bf16 | 0 | 0.00 | FAILED: colab new failed (exit code 1); a machine may still appear: run colab sessions |
| 20261215-1222 | llama32-3b | 13afe5124825 | L4 | bf16 | 0 | 0.00 | FAILED: colab new failed (exit code 1); a machine may still appear: run colab sessions |
| 20261215-1242 | llama32-3b | 13afe5124825 | L4 | bf16 | 0 | 0.00 | FAILED: colab new failed (exit code 1); a machine may still appear: run colab sessions |
| 20261215-1303 | llama32-3b | 13afe5124825 | L4 | bf16 | 0 | 0.00 | FAILED: colab new failed (exit code 1); a machine may still appear: run colab sessions |
| 20261215-1403 | llama32-3b | 13afe5124825 | NVIDIA L4 | bf16 | 56 | 2.45 | ok; code 39216e9 |
