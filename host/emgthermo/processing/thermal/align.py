"""Alineación entre termogramas de una misma vista (traslación entera en píxeles).

La cámara se mueve un poco entre capturas, así que las ROI definidas sobre la imagen de referencia
se desplazan por el corrimiento estimado de cada captura; las temperaturas no se remuestrean.

Dos métodos:
  edges (por defecto)  correlación normalizada de la magnitud del gradiente (bordes del cuerpo y de los
                       objetos), búsqueda gruesa a media resolución y fina a resolución completa. Los
                       bordes no cambian cuando la piel se calienta o se enfría, así que es robusto entre
                       capturas antes y después del ejercicio. Es el mismo algoritmo de la página web
                       (web/src/thermo/core.ts, estimateShift).
  phase                correlación de fase sobre la temperatura estandarizada (método original). En S01
                       dio picos < 0.12 en T3–T7 y corrimientos que no coinciden con los bordes: se
                       conserva solo para comparar.
"""
from __future__ import annotations

import numpy as np


def _standardize(a: np.ndarray) -> np.ndarray:
    a = np.where(np.isfinite(a), a, np.nanmedian(a)).astype(float)
    a = (a - a.mean()) / (a.std() or 1.0)
    win = np.outer(np.hanning(a.shape[0]), np.hanning(a.shape[1]))  # reduce el efecto de los bordes
    return a * win


# Calidad mínima para considerar confiable la alineación, por método
MIN_SCORE = {"edges": 0.4, "phase": 0.05}


def _edges(a: np.ndarray, f: int) -> np.ndarray:
    """Magnitud del gradiente (diferencias centrales, bordes replicados) de la imagen reducida por `f`
    (promedio de bloques), estandarizada. Igual que prep() de core.ts."""
    a = np.where(np.isfinite(a), a, np.nanmedian(a)).astype(float)
    h, w = a.shape[0] // f, a.shape[1] // f
    s = a[:h * f, :w * f].reshape(h, f, w, f).mean(axis=(1, 3))
    p = np.pad(s, 1, mode="edge")
    gx = (p[1:-1, 2:] - p[1:-1, :-2]) / 2
    gy = (p[2:, 1:-1] - p[:-2, 1:-1]) / 2
    g = np.hypot(gx, gy)
    return (g - g.mean()) / (g.std() or 1.0)


def _ncc(r: np.ndarray, g: np.ndarray, dx: int, dy: int) -> float:
    """Correlación normalizada en la zona común con g desplazada (dx, dy)."""
    h, w = r.shape
    a = r[max(0, -dy):min(h, h - dy), max(0, -dx):min(w, w - dx)]
    b = g[max(0, dy):min(h, h + dy), max(0, dx):min(w, w + dx)]
    a, b = a - a.mean(), b - b.mean()
    den = np.sqrt((a * a).sum() * (b * b).sum())
    return float((a * b).sum() / den) if den else 0.0


def estimate_shift_edges(ref: np.ndarray, img: np.ndarray, max_shift: int = 40) -> tuple[int, int, float]:
    """(dx, dy, r) por correlación de bordes; r ≈ 1 coincidencia perfecta, < 0.4 dudoso."""
    if ref.shape != img.shape:
        raise ValueError(f"tamaños distintos: {ref.shape} vs {img.shape}")
    f = 2
    rc, ic = _edges(ref, f), _edges(img, f)
    m = int(np.ceil(max_shift / f))
    best = max((_ncc(rc, ic, dx, dy), dx, dy) for dy in range(-m, m + 1) for dx in range(-m, m + 1))
    rf, imf = _edges(ref, 1), _edges(img, 1)
    cx, cy = best[1] * f, best[2] * f
    best = max((_ncc(rf, imf, dx, dy), dx, dy) for dy in range(cy - f, cy + f + 1) for dx in range(cx - f, cx + f + 1)
               if abs(dx) <= max_shift and abs(dy) <= max_shift)
    return best[1], best[2], best[0]


def estimate_shift(ref: np.ndarray, img: np.ndarray, max_shift: int = 60, method: str = "edges") -> tuple[int, int, float]:
    """(dx, dy, calidad) tal que img[y + dy, x + dx] ≈ ref[y, x]. Ver MIN_SCORE para la calidad."""
    if method == "edges":
        return estimate_shift_edges(ref, img, min(max_shift, 40))
    return estimate_shift_phase(ref, img, max_shift)


def estimate_shift_phase(ref: np.ndarray, img: np.ndarray, max_shift: int = 60) -> tuple[int, int, float]:
    """(dx, dy, pico) tal que img[y + dy, x + dx] ≈ ref[y, x].

    `pico` es la altura normalizada de la correlación de fase (≈1 = coincidencia perfecta; < 0.05
    sugiere que el corrimiento no es confiable).
    """
    if ref.shape != img.shape:
        raise ValueError(f"tamaños distintos: {ref.shape} vs {img.shape}")
    f_ref, f_img = np.fft.fft2(_standardize(ref)), np.fft.fft2(_standardize(img))
    cross = f_img * np.conj(f_ref)
    corr = np.fft.ifft2(cross / (np.abs(cross) + 1e-12)).real
    h, w = corr.shape
    dys = np.fft.fftfreq(h, 1 / h).astype(int)
    dxs = np.fft.fftfreq(w, 1 / w).astype(int)
    keep = (np.abs(dys)[:, None] <= max_shift) & (np.abs(dxs)[None, :] <= max_shift)
    corr = np.where(keep, corr, -np.inf)
    iy, ix = np.unravel_index(np.argmax(corr), corr.shape)
    return int(dxs[ix]), int(dys[iy]), float(corr[iy, ix])


def shift_roi(roi: dict, dx: int, dy: int) -> dict:
    """Copia de la ROI desplazada (dx, dy) píxeles."""
    r = dict(roi)
    if r.get("type") == "rect" and r.get("x") is not None:
        r["x"], r["y"] = int(r["x"]) + dx, int(r["y"]) + dy
    elif r.get("points"):
        r["points"] = [[x + dx, y + dy] for x, y in r["points"]]
    return r
