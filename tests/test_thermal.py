"""Módulo térmico y estructura de carpetas de la sesión, con datos sintéticos."""
import io
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from emgthermo.core import layout
from emgthermo.core.session import Session
from emgthermo.processing.thermal.index import build_index, fill_times
from emgthermo.processing.thermal.loader import ThermalFormatError, read_jpg, read_matrix_csv, split_jpg
from emgthermo.processing.thermal.roi import roi_mask, roi_stats, view_masks

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "analysis"))


def synthetic(h=12, w=16):
    """Fondo a 22 °C con un rectángulo caliente (34 °C) en x 4–9, y 3–7."""
    t = np.full((h, w), 22.0)
    t[3:8, 4:10] = 34.0
    t[0, 0] = 25.7
    return t


def write_fotric(path: Path, t: np.ndarray) -> None:
    """Como AnalyzIR en español: coma decimal y coma como separador, coma final."""
    path.write_text("\n".join(",".join(f"{v:.1f}".replace(".", ",") for v in row) + "," for row in t) + "\n")


@pytest.mark.parametrize("fmt", ["comma_pairs", "semicolon", "dot"])
def test_read_matrix_formats(tmp_path, fmt):
    t = synthetic()
    p = tmp_path / "m.csv"
    if fmt == "comma_pairs":
        write_fotric(p, t)
    elif fmt == "semicolon":
        p.write_text("\n".join(";".join(f"{v:.1f}".replace(".", ",") for v in r) for r in t))
    else:
        p.write_text("\n".join(",".join(f"{v:.1f}" for v in r) for r in t))
    m = read_matrix_csv(p)
    assert m.shape == t.shape
    np.testing.assert_allclose(m, t)


def test_read_matrix_rejects_ragged(tmp_path):
    p = tmp_path / "bad.csv"
    p.write_text("23,1,24,2,\n23,1,\n")
    with pytest.raises(ThermalFormatError):
        read_matrix_csv(p)


def test_split_and_read_jpg(tmp_path):
    from PIL import Image

    parts = []
    for color in ((255, 0, 0), (0, 0, 255)):
        b = io.BytesIO()
        Image.new("RGB", (8, 6), color).save(b, "JPEG")
        parts.append(b.getvalue())
    p = tmp_path / "IR_x.jpg"
    p.write_bytes(parts[0] + b"\x00" * 50 + parts[1])  # Datos intermedios como en la H6
    assert len(split_jpg(p)) == 2
    ir, vis = read_jpg(p)
    assert ir.shape == (6, 8, 3) and vis is not None
    assert ir[..., 0].mean() > 200 and vis[..., 2].mean() > 200


def test_roi_rect_polygon_and_exclusion():
    t = synthetic()
    rect = {"type": "rect", "x": 4, "y": 3, "w": 6, "h": 5}
    s = roi_stats(t, roi_mask(rect, t.shape))
    assert s["n_px"] == 30 and s["mean"] == pytest.approx(34.0) and s["std"] == pytest.approx(0.0)
    poly = {"type": "polygon", "points": [[4, 3], [10, 3], [10, 8], [4, 8]]}
    assert roi_mask(poly, t.shape).sum() == 30
    cfg = {"views": {"ANT": {"rois": [dict(rect, name="VL"), {"name": "rodilla", "type": "polygon", "points": []}]}},
           "exclude": {"ANT": [{"type": "rect", "x": 4, "y": 3, "w": 2, "h": 5}]}}
    masks, pending = view_masks(cfg, "ANT", t.shape)
    assert masks["VL"].sum() == 20 and pending == ["rodilla"]


def test_session_layout_and_index(tmp_path):
    s = Session.create(tmp_path, "S99")
    s.event("THERMAL_T1")
    s.close()
    assert layout.thermal_raw_dir(s.folder).is_dir() and not (s.folder / "video").exists()
    write_fotric(layout.thermal_raw_dir(s.folder) / "a.csv", synthetic())
    (layout.thermal_raw_dir(s.folder) / "a.jpg").write_bytes(b"")
    idx = build_index(s.folder, 0.98)
    assert list(idx["file"]) == ["raw/a.csv"] and idx.loc[0, "jpg"] == "raw/a.jpg"
    # Lo llenado a mano se conserva al reconstruir
    idx.loc[0, ["moment", "view"]] = ["T1", "ANT"]
    idx.to_csv(layout.thermal_dir(s.folder) / "index.csv", index=False)
    write_fotric(layout.thermal_raw_dir(s.folder) / "b.csv", synthetic())
    idx = build_index(s.folder, 0.98)
    assert len(idx) == 2 and idx.loc[0, "moment"] == "T1"
    filled = fill_times(idx, pd.read_csv(s.folder / "events.csv"))
    assert np.isfinite(filled.loc[0, "t_pc_s"]) and pd.isna(filled.loc[1, "t_pc_s"])


def test_delta_table_with_repeatability():
    from run_thermal_analysis import delta_table

    stats = pd.DataFrame([
        {"view": "ANT", "roi": "VL", "moment": "BASELINE", "mean": 30.0},
        {"view": "ANT", "roi": "VL", "moment": "BASELINE", "mean": 30.2},
        {"view": "ANT", "roi": "VL", "moment": "T1", "mean": 30.1},
        {"view": "ANT", "roi": "VL", "moment": "T7", "mean": 31.1},
    ])
    d = delta_table(stats, "T1").set_index("moment")
    assert d.loc["T1", "delta_c"] == pytest.approx(0.0)
    assert d.loc["T7", "delta_c"] == pytest.approx(1.0)
    assert d.loc["T7", "exceeds_repeatability"]  # 1.0 > 2 × 0.141


def test_repeated_stages_are_numbered():
    from emgthermo.processing.session_io import SessionData, base_stage

    names = ["REST_START", "REST_END", "PAUSA_START", "PAUSA_END", "SERIE_1_START", "SERIE_1_END",
             "PAUSA_START", "PAUSA_END", "SERIE_1_START", "SERIE_1_END"]
    ev = pd.DataFrame({"event": names, "t_s": np.arange(len(names), dtype=float), "t_pc_s": 0.0, "detail": ""})
    sess = SessionData(Path("."), pd.DataFrame(), ev, {}, np.array([]), 2000.0, 8, 0.0)
    w = sess.stage_windows()
    assert list(w) == ["REST", "PAUSA", "SERIE_1", "PAUSA#2", "SERIE_1#2"]
    assert w["PAUSA#2"] == (6.0, 7.0) and base_stage("PAUSA#2") == "PAUSA"


def test_estimate_shift_recovers_translation_and_ignores_offset():
    from emgthermo.processing.thermal.align import estimate_shift, shift_roi

    rng = np.random.default_rng(0)
    ref = np.full((120, 160), 22.0)
    ref[30:110, 40:80] = 30.0 + rng.normal(0, 0.2, (80, 40))   # "pierna"
    ref[30:110, 100:130] = 29.0
    img = np.roll(np.roll(ref, 7, axis=0), -12, axis=1) - 20.0  # desplazada y con −20 °C
    dx, dy, peak = estimate_shift(ref, img)
    assert (dx, dy) == (-12, 7) and peak > 0.05
    assert shift_roi({"type": "rect", "x": 10, "y": 5, "w": 3, "h": 3}, dx, dy)["x"] == -2
