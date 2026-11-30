"""Filtros de fase cero, RMS por ventanas y envolvente."""
from __future__ import annotations

import numpy as np
from scipy import signal


def bandpass(x, fs: float, band=(20, 300), order: int = 4, notch_hz: float | None = None) -> np.ndarray:
    """Pasa-banda Butterworth de fase cero (sosfiltfilt). band[0] None = solo pasa-bajas."""
    x = np.asarray(x, dtype=np.float64)
    lo, hi = band
    hi = min(hi, 0.45 * fs)
    if lo:
        sos = signal.butter(order, [lo, hi], btype="bandpass", fs=fs, output="sos")
    else:
        sos = signal.butter(order, hi, btype="lowpass", fs=fs, output="sos")
    y = signal.sosfiltfilt(sos, x - np.mean(x))
    if notch_hz:
        b, a = signal.iirnotch(notch_hz, 30, fs)
        y = signal.filtfilt(b, a, y)
    return y


def moving_rms(x, fs: float, window_ms: float = 500, overlap: float = 0.5, t0: float = 0.0):
    """RMS en ventanas. Devuelve (t_centro_s, rms). t0 = tiempo de la primera muestra."""
    x = np.asarray(x, dtype=np.float64)
    n = int(round(window_ms * 1e-3 * fs))
    hop = max(1, int(round(n * (1 - overlap))))
    if len(x) < n:
        return np.array([]), np.array([])
    starts = np.arange(0, len(x) - n + 1, hop)
    c = np.concatenate([[0.0], np.cumsum(x ** 2)])
    rms = np.sqrt((c[starts + n] - c[starts]) / n)
    t = t0 + (starts + n / 2) / fs
    return t, rms


def envelope(x, fs: float, lowpass_hz: float = 3.0, order: int = 4) -> np.ndarray:
    """Envolvente lineal: rectificación de onda completa + pasa-bajas de fase cero."""
    sos = signal.butter(order, lowpass_hz, btype="lowpass", fs=fs, output="sos")
    return np.maximum(signal.sosfiltfilt(sos, np.abs(np.asarray(x, dtype=np.float64))), 0.0)
