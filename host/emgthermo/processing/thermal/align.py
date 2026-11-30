"""Alineación entre termogramas de una misma vista (traslación entera en píxeles).

La cámara se mueve un poco entre capturas, así que las ROI definidas sobre la imagen de referencia
se desplazan por el corrimiento estimado de cada captura; las temperaturas no se remuestrean.
El corrimiento se estima con correlación de fase sobre la imagen estandarizada (media 0, DE 1),
lo que lo hace insensible a un desfase constante de temperatura entre capturas.
"""
from __future__ import annotations

import numpy as np


def _standardize(a: np.ndarray) -> np.ndarray:
    a = np.where(np.isfinite(a), a, np.nanmedian(a)).astype(float)
    a = (a - a.mean()) / (a.std() or 1.0)
    win = np.outer(np.hanning(a.shape[0]), np.hanning(a.shape[1]))  # reduce el efecto de los bordes
    return a * win


def estimate_shift(ref: np.ndarray, img: np.ndarray, max_shift: int = 60) -> tuple[int, int, float]:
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
