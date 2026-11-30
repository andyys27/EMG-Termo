"""Procesamiento EMG con una sesión sintética de valores conocidos."""
import json
from pathlib import Path

import numpy as np
import pandas as pd
import pytest

from emgthermo.hardware.circuit_model import CircuitModel
from emgthermo.processing.emg import features as ft
from emgthermo.processing.emg import segmentation as sg
from emgthermo.processing.emg.filters import bandpass, envelope, moving_rms
from emgthermo.processing.pipeline import run_pipeline

FS = 2000
T_PC0 = 1_800_000_000.0     # Hora de la PC de EMG_START
REPS = [(30.0 + 3 * k, 33.0 + 3 * k) for k in range(5)]


# --- unidades ----------------------------------------------------------------------------------
def test_rms_mdf_onset():
    t = np.arange(0, 2, 1 / FS)
    x = 3 * np.sin(2 * np.pi * 100 * t)
    _, r = moving_rms(x, FS, 500, 0.5)
    assert np.allclose(r, 3 / np.sqrt(2), rtol=1e-3)
    assert ft.median_frequency(x, FS) == pytest.approx(100, abs=4)
    env = np.where(t > 1.2, 5.0, 0.0)
    assert ft.detect_onset(t, env, 1.0, 0, 2, 0.025) == pytest.approx(1.2, abs=1e-3)


def test_circuit_model_nominal():
    cm = CircuitModel.from_devices({"adc": {"v_per_count": None, "full_scale_v": 3.1, "max_count_raw": 4095},
                                    "analog": {"gain_total": None, "gain_nominal": 100}}, 8)
    assert not cm.measured
    assert cm.to_uv(np.array([2000 * 8, 2001 * 8]), offset_counts=2000)[1] == pytest.approx(3.1 / 4095 / 100 * 1e6)


# --- sesión sintética --------------------------------------------------------------------------
def _amplitude(t):
    """Amplitud del EMG (µV) del VL: reposo 5, MVC 400 y, por repetición, la fase de pico más alta."""
    amp = np.full_like(t, 5.0)
    amp[(t >= 14) & (t < 20)] = 400
    for a, b in REPS:
        d = b - a
        amp[(t >= a) & (t < a + d / 3)] = 60
        amp[(t >= a + d / 3) & (t < a + 2 * d / 3)] = 200
        amp[(t >= a + 2 * d / 3) & (t < b)] = 100
    return amp


@pytest.fixture
def synthetic_session(tmp_path):
    rng = np.random.default_rng(0)
    t = np.arange(0, 60, 1 / FS)
    uv_per_count = 3.1 / 4095 / 107 * 1e6
    vl = _amplitude(t) * rng.standard_normal(len(t))
    bf = 0.3 * _amplitude(t) * rng.standard_normal(len(t))
    to_sum = lambda uv: np.clip(np.round((2000 + uv / uv_per_count) * 8), 0, 32760).astype(int)  # noqa: E731
    folder = tmp_path / "SYN_20261124_000000"
    folder.mkdir()
    n = len(t)
    pd.DataFrame(dict(t_us=(t * 1e6).astype(np.int64) + 5_000_000, ch1=to_sum(vl), ch2=to_sum(bf),
                      flags=0, seq=np.arange(n) // 20)).to_csv(folder / "emg_raw.csv", index=False)
    ev = [("EMG_START", 0.0), ("REST_START", 2), ("REST_END", 12), ("MVC_START", 14),
          ("MVC_END", 20), ("PAUSA_START", 22), ("PAUSA_END", 26), ("SERIE_1_START", 29.5),
          ("SERIE_1_END", 46.5), ("EMG_STOP", 60)]
    pd.DataFrame([(T_PC0 + s, e, "") for e, s in ev], columns=["t_pc_s", "event", "detail"]).sort_values(
        "t_pc_s").to_csv(folder / "events.csv", index=False)
    (folder / "session.json").write_text(json.dumps(dict(fs_hz=FS, os_factor=8, device_info=dict(fs_hz=FS, os=8))))

    return folder


@pytest.fixture
def proto(tmp_path):
    """Protocolo real con la duración de las repeticiones sintéticas (3 s) y 5 reps por serie."""
    import yaml

    cfg = yaml.safe_load((Path(__file__).resolve().parents[1] / "config" / "protocol_squat.yaml").read_text())
    cfg["exercise"].update(rep_duration_s=3.0, reps_per_series=5)
    path = tmp_path / "proto.yaml"
    path.write_text(yaml.safe_dump(cfg))
    return str(path)


def test_pipeline_end_to_end(synthetic_session, proto):
    folder = synthetic_session
    out = run_pipeline(folder, protocol_path=proto, verbose=False)
    emg = folder / "processed" / "emg"
    for name in ("tablas/features_phase.csv", "tablas/onsets.csv", "reference.json", "tablas/summary_stages.csv",
                 "tablas/stats_by_phase.csv", "tablas/reps.csv", "pipeline.json",
                 "figuras/01_registro_completo.png", "figuras/04_rms_por_fase.png",
                 "figuras/06_patron_activacion_repeticion.png", "figuras/08_mdf_fatiga.png"):
        assert (emg / name).exists(), name
    assert (folder / "processed" / "README.md").exists()
    assert out["meta"]["segmentation"] == "emg_peaks"
    assert len(out["reps"]) == 5 and out["reps"]["valid"].all()

    st = out["stats"].set_index(["muscle", "phase"])["rms_mean_pct_mean"]
    assert st["VL", "pico"] > st["VL", "recuperacion"] > st["VL", "inicio"]
    stages = out["stages"].set_index(["stage", "muscle"])
    assert stages.loc[("REST", "VL"), "rms_mean_pct"] < st["VL", "inicio"]

    # MVC sintético de 400 µV de amplitud → RMS ≈ 400 µV (filtro 20–300 Hz deja pasar parte del ruido blanco)
    refs = out["refs"]
    assert refs["VL"]["all_mv"]["mvc"] > refs["VL"]["all_mv"]["mean_valid_peaks"]
    assert refs["BF"]["value_mv"] < refs["VL"]["value_mv"]

    on = out["onsets"]
    lat = on[on["muscle"] == "VL"]["latency_s_from_rep_start"]
    status = on[on["muscle"] == "VL"]["onset_status"].tolist()
    # Las repeticiones sintéticas van una tras otra sin reposo: solo la primera empieza en silencio
    assert status[0] == "ok" and abs(lat.iloc[0]) < 0.6
    assert set(status[1:]) == {"activo_al_inicio"} and lat.iloc[1:].isna().all()


def test_pipeline_single_channel(synthetic_session, proto):
    out = run_pipeline(synthetic_session, segmentation="emg_peaks", channels=["ch1"], protocol_path=proto,
                       make_figures=False, verbose=False)
    assert len(out["reps"]) == 5
    assert set(out["features"]["muscle"]) == {"VL"}


def test_onset_not_measurable_when_window_starts_active():
    from emgthermo.processing.emg.features import detect_onset_status

    t = np.arange(0, 2, 0.001)
    quiet_then_active = np.where(t > 0.8, 10.0, 0.0)
    assert detect_onset_status(t, quiet_then_active, 5.0, 0.0, 2.0) == (pytest.approx(0.801, abs=1e-3), "ok")
    assert detect_onset_status(t, np.full_like(t, 10.0), 5.0, 0.0, 2.0) == (None, "activo_al_inicio")
    assert detect_onset_status(t, np.zeros_like(t), 5.0, 0.0, 2.0) == (None, "sin_cruce")


def test_stage_roles_from_template():
    from types import SimpleNamespace

    from emgthermo.processing.pipeline import _is_task, _stage_roles

    tpl = {"stages": [{"event": "BASE", "role": "rest"}, {"event": "CARRERA", "role": "task"},
                      {"event": "FUERZA", "role": "mvc"}]}
    r = _stage_roles(SimpleNamespace(meta={"protocol_template": tpl}))
    assert r["rest"] == ["BASE"] and r["mvc"] == ["FUERZA"]
    assert _is_task("CARRERA#2", r["task"]) and not _is_task("SERIE_1", r["task"])
    legacy = _stage_roles(SimpleNamespace(meta={}))  # Sesiones sin plantilla (S01)
    assert _is_task("SERIE_2", legacy["task"]) and legacy["rest"] == ["REST"]
