"""Referencias de normalización (se calculan todas; el protocolo elige cuál se usa).

  mean_valid_peaks  promedio del RMS máximo de cada repetición válida
  max_rms           RMS máximo de todas las ventanas de la sesión
  mvc               RMS máximo dentro de la etapa MVC, sin los bordes (discard_edges_s)
"""
from __future__ import annotations

import numpy as np

METHODS = ("mean_valid_peaks", "max_rms", "mvc")


def references(t_rms, rms, rep_peaks_valid, mvc_window: tuple[float, float] | None = None,
               discard_edges_s: float = 1.0, t_range: tuple[float, float] | None = None) -> dict:
    """Devuelve {método: valor o None}. rep_peaks_valid: RMS máximo de cada repetición válida."""
    t_rms, rms = np.asarray(t_rms), np.asarray(rms)
    out: dict[str, float | None] = {m: None for m in METHODS}
    peaks = [p for p in rep_peaks_valid if np.isfinite(p)]
    if peaks:
        out["mean_valid_peaks"] = float(np.mean(peaks))
    m = np.ones_like(t_rms, bool) if t_range is None else (t_rms >= t_range[0]) & (t_rms <= t_range[1])
    if m.any():
        out["max_rms"] = float(rms[m].max())
    if mvc_window:
        a, b = mvc_window[0] + discard_edges_s, mvc_window[1] - discard_edges_s
        mm = (t_rms >= a) & (t_rms <= b)
        if mm.any():
            out["mvc"] = float(rms[mm].max())
    return out


def choose(refs: dict, method: str) -> tuple[str, float | None]:
    """El método pedido; si no hay valor, el siguiente disponible en METHODS."""
    if refs.get(method):
        return method, refs[method]
    for m in METHODS:
        if refs.get(m):
            return m, refs[m]
    return method, None
