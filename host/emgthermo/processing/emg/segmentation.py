"""Repeticiones de la sentadilla y su división en fases.

Dos fuentes (protocol_squat.yaml → segmentation_priority):
  metronome  cortes regulares de rep_duration_s desde el inicio de la serie (supone que la persona sigue el ritmo)
  emg_peaks  picos de la envolvente EMG (VL); límites a medio camino entre picos
"""
from __future__ import annotations

from dataclasses import dataclass

import numpy as np
from scipy import signal


@dataclass
class Rep:
    series: int
    rep: int
    t_start: float
    t_end: float
    source: str
    t_peak: float | None = None   # Pico de EMG

    @property
    def duration(self) -> float:
        return self.t_end - self.t_start


def reps_from_metronome(t0: float, t1: float, rep_duration_s: float, series: int = 1,
                        max_reps: int | None = None) -> list[Rep]:
    n = int((t1 - t0) // rep_duration_s)
    if max_reps:
        n = min(n, max_reps)
    return [Rep(series, k + 1, t0 + k * rep_duration_s, t0 + (k + 1) * rep_duration_s, "metronome")
            for k in range(n)]


def reps_from_emg(t_env, env, t0: float, t1: float, rep_duration_s: float, series: int = 1,
                  max_reps: int | None = None, min_rel_height: float = 0.3) -> list[Rep]:
    """Picos de la envolvente (separados ≥ 0.6·rep_duration) con altura ≥ min_rel_height del máximo."""
    t, e = np.asarray(t_env, float), np.asarray(env, float)
    m = (t >= t0) & (t <= t1)
    if m.sum() < 3:
        return []
    tt, ee = t[m], e[m]
    dt = np.median(np.diff(tt))
    base = np.percentile(ee, 10)
    peaks, _ = signal.find_peaks(ee, distance=max(1, int(0.6 * rep_duration_s / dt)),
                                 height=base + min_rel_height * (ee.max() - base))
    if max_reps and len(peaks) > max_reps:  # Quedarse con los más altos, en orden temporal
        peaks = np.sort(peaks[np.argsort(ee[peaks])[::-1][:max_reps]])
    if len(peaks) == 0:
        return []
    tp = tt[peaks]
    half = np.median(np.diff(tp)) / 2 if len(tp) > 1 else rep_duration_s / 2
    bounds = np.r_[tp[0] - half, (tp[:-1] + tp[1:]) / 2, tp[-1] + half]
    bounds = np.clip(bounds, t0, t1)
    return [Rep(series, k + 1, float(bounds[k]), float(bounds[k + 1]), "emg_peaks", float(tp[k]))
            for k in range(len(tp))]


def split_phases(rep: Rep, phases: list[dict]) -> list[tuple[str, float, float]]:
    """[(nombre, t_a, t_b)] según fracciones de la duración de la repetición."""
    return [(p["name"], rep.t_start + p["start"] * rep.duration, rep.t_start + p["end"] * rep.duration)
            for p in phases]
