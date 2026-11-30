"""Regiones de interés (ROI) y estadísticos de temperatura.

Las ROI están en config/thermal_rois.json, en píxeles de la matriz (x a la derecha, y hacia abajo):
  {"name": "BF", "type": "rect", "x": 10, "y": 20, "w": 30, "h": 40}
  {"name": "VL", "type": "polygon", "points": [[x1, y1], [x2, y2], ...]}
"""
from __future__ import annotations

import json
from pathlib import Path

import numpy as np

STATS = ("mean", "max", "min", "std", "p90", "n_px")


def load_rois(path: str | Path) -> dict:
    return json.loads(Path(path).read_text())


def is_defined(roi: dict) -> bool:
    if roi.get("type") == "rect":
        return all(roi.get(k) is not None for k in ("x", "y", "w", "h"))
    return len(roi.get("points") or []) >= 3


def roi_mask(roi: dict, shape: tuple[int, int]) -> np.ndarray:
    h, w = shape
    if roi["type"] == "rect":
        m = np.zeros(shape, bool)
        x, y = int(roi["x"]), int(roi["y"])
        m[max(y, 0):min(y + int(roi["h"]), h), max(x, 0):min(x + int(roi["w"]), w)] = True
        return m
    if roi["type"] == "polygon":
        from matplotlib.path import Path as MplPath

        yy, xx = np.mgrid[:h, :w]
        pts = np.c_[xx.ravel() + 0.5, yy.ravel() + 0.5]  # centro del píxel
        return MplPath(roi["points"]).contains_points(pts).reshape(shape)
    raise ValueError(f"tipo de ROI desconocido: {roi['type']}")


def roi_stats(temp: np.ndarray, mask: np.ndarray) -> dict:
    v = temp[mask]
    v = v[np.isfinite(v)]
    if not len(v):
        return {k: np.nan for k in STATS} | {"n_px": 0}
    return {"mean": float(v.mean()), "max": float(v.max()), "min": float(v.min()),
            "std": float(v.std(ddof=1)) if len(v) > 1 else 0.0,
            "p90": float(np.percentile(v, 90)), "n_px": int(len(v))}


def view_masks(cfg: dict, view: str, shape: tuple[int, int],
               shift: tuple[int, int] = (0, 0)) -> tuple[dict[str, np.ndarray], list[str]]:
    """{nombre: máscara} de las ROI definidas en la vista (ya sin zonas excluidas) y las pendientes.

    `shift` = (dx, dy) desplaza todas las ROI y exclusiones (alineación entre capturas).
    """
    from .align import shift_roi

    dx, dy = shift
    vcfg = cfg.get("views", {}).get(view)
    if vcfg is None:
        raise KeyError(f"vista {view!r} no está en thermal_rois.json")
    excl = np.zeros(shape, bool)
    for r in cfg.get("exclude", {}).get(view, []):
        if is_defined(r):
            excl |= roi_mask(shift_roi(r, dx, dy), shape)
    masks, pending = {}, []
    for r in vcfg["rois"]:
        if is_defined(r):
            masks[r["name"]] = roi_mask(shift_roi(r, dx, dy), shape) & ~excl
        else:
            pending.append(r["name"])
    return masks, pending
