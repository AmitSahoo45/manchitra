# ADR 0001: Dots only; no map library

Status: accepted, 14 Dec 2026.

## Context

A reader will expect a base map under the dots. Publishing a map of India that does not match
Survey of India maps is an offence under the Criminal Law Amendment Act 1961, s.2(2), with up to
six months in prison, a fine, or both. This project has no legal review.

## Decision

The site draws dots only, on its own canvas: real place positions from GeoNames and decoded
positions. No border, coastline, state line, base map, map tiles or map library. A decoded
position is described by distance and direction only, never by a country or territory name.
`scripts/check_no_map_lib.py site` runs in CI and fails the build if a map library, tiles or
boundary data appear in `site/`.

## Consequences

- The dot cloud must carry the shape of India by itself. It is tested with one person for five
  seconds; if it fails, text labels for eight cities are added, never an outline.
- The page states that it is a scatter plot of place points, not a map, and shows no boundaries.
