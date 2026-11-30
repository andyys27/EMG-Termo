"""Características por intervalo: RMS medio y máximo, frecuencia mediana y latencia de inicio."""
from __future__ import annotations

import numpy as np
from scipy import signal


def rms_stats(t_rms, rms, t_a: float, t_b: float) -> dict:
    """Estadísticos de las ventanas RMS cuyo centro cae en [t_a, t_b)."""
    t_rms, rms = np.asarray(t_rms), np.asarray(rms)
    m = (t_rms >= t_a) & (t_rms < t_b)
    if not m.any():
        return dict(rms_mean=np.nan, rms_max=np.nan, n_windows=0)
    return dict(rms_mean=float(rms[m].mean()), rms_max=float(rms[m].max()), n_windows=int(m.sum()))


def median_frequency(x, fs: float, band=(20, 300)) -> float:
    """Frecuencia mediana (Hz) del espectro de Welch dentro de `band`."""
    x = np.asarray(x, dtype=np.float64)
    if len(x) < 64:
        return np.nan
    f, p = signal.welch(x - x.mean(), fs=fs, nperseg=min(len(x), 512))
    m = (f >= band[0]) & (f <= band[1])
    if not m.any() or p[m].sum() <= 0:
        return np.nan
    c = np.cumsum(p[m])
    return float(f[m][np.searchsorted(c, c[-1] / 2)])


def onset_threshold(env_rest, k_sd: float = 3.0) -> float:
    env_rest = np.asarray(env_rest, dtype=np.float64)
    return float(env_rest.mean() + k_sd * env_rest.std())


def detect_onset_status(t, env, threshold: float, t_from: float, t_to: float,
                        min_duration_s: float = 0.025) -> tuple[float | None, str]:
    """(inicio, estado). Inicio = primer cruce del umbral sostenido ≥ min_duration_s en [t_from, t_to].

    Solo hay inicio si antes del cruce la envolvente estuvo por debajo del umbral; si la ventana
    empieza ya activa, el músculo no se relajó entre repeticiones y la latencia no es medible.
    Estados: "ok", "activo_al_inicio", "sin_cruce", "sin_datos".
    """
    t, env = np.asarray(t), np.asarray(env)
    m = (t >= t_from) & (t <= t_to)
    if not m.any():
        return None, "sin_datos"
    tt, above = t[m], env[m] > threshold
    n_min = max(1, int(round(min_duration_s / np.median(np.diff(tt))))) if len(tt) > 1 else 1
    if above[:n_min].all():
        return None, "activo_al_inicio"
    run = 0
    for i, a in enumerate(above):
        run = run + 1 if a else 0
        if run >= n_min:
            return float(tt[i - n_min + 1]), "ok"
    return None, "sin_cruce"


def detect_onset(t, env, threshold: float, t_from: float, t_to: float, min_duration_s: float = 0.025) -> float | None:
    """Inicio de la activación o None si no es medible (ver detect_onset_status)."""
    return detect_onset_status(t, env, threshold, t_from, t_to, min_duration_s)[0]
