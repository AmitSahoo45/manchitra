# ADR 0003: Plain-text prompts with no chat template; base models where they exist

Status: accepted, 14 Dec 2026.

## Context

The models differ: some are base models, some are chat-tuned. A chat template would give each
model a different input, and a "City, Country" prompt reads the activation at the country token.

## Decision

Every model gets the same plain text: `In India, there is a place called {name}`. No chat
template, no end token. The place name is the last thing the model reads, and the activation is
read at the last token of the name. Base models are used where they exist.

## Consequences

- Chat-tuned models (for example sarvam-m) see text off their usual format. This is stated in the
  limits.
- The prompt renderer refuses any template whose output does not end with the name.
