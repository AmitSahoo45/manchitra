"""Shared test data builders."""

import numpy as np


def suffix_names_and_positions(rng: np.random.Generator) -> tuple[list[str], np.ndarray]:
    """300 '-pur' names in one region and 300 '-halli' names in another (Task 5 construction)."""
    letters = list("abdgklmnrst")
    pur = ["".join(rng.choice(letters, 4)) + "pur" for _ in range(300)]
    halli = ["".join(rng.choice(letters, 4)) + "halli" for _ in range(300)]
    y = np.vstack([rng.normal((-500, 300), 40, (300, 2)), rng.normal((400, -600), 40, (300, 2))])
    return pur + halli, y
