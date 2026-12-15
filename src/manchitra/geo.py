"""Earth maths: distances, the local km grid, 0.5 degree cells and 8-way directions.

The local grid is a flat projection centred at 22.0 N, 79.0 E and scaled by cos(22 deg). It is
used only as the regression target. Errors are always haversine distances after converting back.
"""

from __future__ import annotations

import math
from typing import overload

import numpy as np
import numpy.typing as npt

EARTH_RADIUS_KM = 6371.0088
GRID_ORIGIN_LAT = 22.0
GRID_ORIGIN_LON = 79.0
_KM_PER_RAD = EARTH_RADIUS_KM
_COS_ORIGIN = math.cos(math.radians(GRID_ORIGIN_LAT))

FloatArray = npt.NDArray[np.float64]

DIRECTIONS = (
    "north",
    "north-east",
    "east",
    "south-east",
    "south",
    "south-west",
    "west",
    "north-west",
)


def _out(value: FloatArray, *inputs: object) -> float | FloatArray:
    """Return a Python float when every input was a scalar, else the array."""
    if all(np.ndim(x) == 0 for x in inputs):
        return float(value)
    return value


@overload
def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float: ...
@overload
def haversine_km(
    lat1: FloatArray | float, lon1: FloatArray | float, lat2: FloatArray, lon2: FloatArray
) -> FloatArray: ...
@overload
def haversine_km(
    lat1: FloatArray, lon1: FloatArray, lat2: FloatArray | float, lon2: FloatArray | float
) -> FloatArray: ...
def haversine_km(
    lat1: FloatArray | float,
    lon1: FloatArray | float,
    lat2: FloatArray | float,
    lon2: FloatArray | float,
) -> FloatArray | float:
    """Great-circle distance in km."""
    p1, p2 = np.radians(lat1), np.radians(lat2)
    dphi = p2 - p1
    dlmb = np.radians(np.asarray(lon2, dtype=np.float64) - np.asarray(lon1, dtype=np.float64))
    a = np.sin(dphi / 2) ** 2 + np.cos(p1) * np.cos(p2) * np.sin(dlmb / 2) ** 2
    d = 2 * EARTH_RADIUS_KM * np.arcsin(np.sqrt(np.clip(a, 0.0, 1.0)))
    return _out(np.asarray(d, dtype=np.float64), lat1, lon1, lat2, lon2)


@overload
def to_local_km(lat: float, lon: float) -> tuple[float, float]: ...
@overload
def to_local_km(lat: FloatArray, lon: FloatArray) -> tuple[FloatArray, FloatArray]: ...
def to_local_km(
    lat: FloatArray | float, lon: FloatArray | float
) -> tuple[FloatArray | float, FloatArray | float]:
    """Degrees to (x_east, y_north) km on the local grid."""
    x = np.radians(np.asarray(lon, dtype=np.float64) - GRID_ORIGIN_LON) * _KM_PER_RAD * _COS_ORIGIN
    y = np.radians(np.asarray(lat, dtype=np.float64) - GRID_ORIGIN_LAT) * _KM_PER_RAD
    return _out(x, lat, lon), _out(y, lat, lon)


@overload
def from_local_km(x: float, y: float) -> tuple[float, float]: ...
@overload
def from_local_km(x: FloatArray, y: FloatArray) -> tuple[FloatArray, FloatArray]: ...
def from_local_km(
    x: FloatArray | float, y: FloatArray | float
) -> tuple[FloatArray | float, FloatArray | float]:
    """Local grid km back to (lat, lon) degrees."""
    lat = GRID_ORIGIN_LAT + np.degrees(np.asarray(y, dtype=np.float64) / _KM_PER_RAD)
    lon = GRID_ORIGIN_LON + np.degrees(
        np.asarray(x, dtype=np.float64) / (_KM_PER_RAD * _COS_ORIGIN)
    )
    return _out(lat, x, y), _out(lon, x, y)


def cell_id(lat: float, lon: float, size: float = 0.5) -> str:
    """Block id of the size-degree cell holding a point: '<floor(lat/size)>_<floor(lon/size)>'."""
    return f"{math.floor(lat / size)}_{math.floor(lon / size)}"


def direction_8(lat1: float, lon1: float, lat2: float, lon2: float) -> str:
    """Compass direction from point 1 to point 2, from the initial bearing in 45 degree sectors."""
    p1, p2 = math.radians(lat1), math.radians(lat2)
    dl = math.radians(lon2 - lon1)
    bearing = math.degrees(
        math.atan2(
            math.sin(dl) * math.cos(p2),
            math.cos(p1) * math.sin(p2) - math.sin(p1) * math.cos(p2) * math.cos(dl),
        )
    )
    return DIRECTIONS[int(((bearing % 360.0) + 22.5) // 45.0) % 8]
