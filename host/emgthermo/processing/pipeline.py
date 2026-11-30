"""Procesamiento EMG de una sesión completa → carpeta processed/emg/ (tablas/ y figuras/).

Pasos: mV (referidos al electrodo) → pasa-banda → RMS (500 ms, 50 %) y envolventes → repeticiones (picos EMG o metrónomo) →
exclusión → características por fase → normalización → latencias → estadística → figuras.
Todos los parámetros vienen de config/protocol_squat.yaml y config/devices.yaml.
"""
from __future__ import annotations

import json
from dataclasses import asdict
from pathlib import Path

import numpy as np
import pandas as pd
import yaml

from ..core import layout
from ..hardware.circuit_model import CircuitModel
from .emg import features as ft
from .emg import normalization as nz
from .emg import segmentation as sg
from .emg.filters import bandpass, envelope, moving_rms
from .session_io import SessionData, base_stage, load_session

REPO = Path(__file__).resolve().parents[3]


class Channel:
    """Señales derivadas de un canal."""

    def __init__(self, ch: str, muscle: str, sess: SessionData, cm: CircuitModel, cfg: dict):
        p, onset = cfg["processing"], cfg["onset"]
        fs = sess.fs
        self.ch, self.muscle = ch, muscle
        counts = cm.counts(sess.raw[ch].to_numpy())
        self.counts = counts
        # Amplitud referida al electrodo en mV (to_uv usa la ganancia de la cadena)
        self.mv = cm.to_uv(sess.raw[ch].to_numpy()) / 1e3
        lo = p.get("highpass_hz", p["bandpass_hz"][0])
        self.band = (lo, p["bandpass_hz"][1])
        self.y = bandpass(self.mv, fs, self.band, notch_hz=p.get("notch_hz"))
        self.t_rms, self.rms = moving_rms(self.y, fs, p["rms_window_ms"], p["rms_overlap"], t0=sess.t[0])
        self.env = envelope(self.y, fs, p["envelope_lowpass_hz"])
        self.env_onset = envelope(self.y, fs, onset["envelope_lowpass_hz"])


def _stage_event_map(cfg: dict) -> dict[str, str]:
    """nombre de etapa (p. ej. 'mvc') → evento ('MVC')."""
    return {s["name"]: s["event"] for s in cfg.get("stages", [])}


def _stage_roles(sess: SessionData) -> dict[str, list[str]]:
    """rol → eventos según la plantilla con que se capturó la sesión. Sin plantilla (sesiones previas a
    las plantillas, como S01) se usan los nombres del protocolo v2.0: REST, MVC y SERIE_k."""
    from ..core.protocols import roles

    tpl = sess.meta.get("protocol_template")
    if tpl:
        return roles(tpl)
    return {"rest": ["REST"], "mvc": ["MVC"], "task": []}


def _is_task(stage: str, task_events: list[str]) -> bool:
    base = base_stage(stage)
    return base in task_events if task_events else base.startswith("SERIE")


def _rest_window(sess: SessionData, ch: Channel) -> tuple[tuple[float, float], str]:
    wins = sess.stage_windows()
    for ev in _stage_roles(sess)["rest"]:
        if ev in wins:
            return wins[ev], ev
    # Sin REST: los 2 s de menor RMS
    t, r = ch.t_rms, ch.rms
    if len(r) == 0:
        return (sess.t[0], sess.t[-1]), "grabación completa"
    n = max(1, int(round(2.0 / np.median(np.diff(t))))) if len(t) > 1 else 1
    k = int(np.argmin(np.convolve(r, np.ones(n) / n, "valid")))
    return (float(t[k]), float(t[min(k + n, len(t) - 1)])), "2 s de menor RMS (no hay REST)"


def _segment(series_windows, method, cfg, ref_ch: Channel, sess: SessionData,
             limit_reps: bool = True):
    ex = cfg["exercise"]
    rep_s = float(ex.get("rep_duration_s") or ex["beats_per_rep"] * 60 / ex["metronome_bpm"])
    tpl = sess.meta.get("protocol_template")
    tpl_max = {s["event"]: s.get("max_reps") for s in tpl["stages"]} if tpl else None
    reps = []
    for k, (name, (a, b)) in enumerate(series_windows, start=1):
        if not limit_reps:
            max_reps = None
        elif tpl_max is not None:  # Con plantilla: el máximo de esa etapa (o sin límite)
            max_reps = tpl_max.get(base_stage(name))
        else:
            max_reps = ex.get("reps_per_series")
        if method == "metronome":
            r = sg.reps_from_metronome(a, b, rep_s, series=k, max_reps=max_reps)
        else:
            r = sg.reps_from_emg(sess.t, ref_ch.env, a, b, rep_s, series=k, max_reps=max_reps)
        reps.extend(r)
    return reps, rep_s


def correct_crosstalk(raw: pd.DataFrame, fs: float, xcfg: dict | None) -> tuple[pd.DataFrame, dict]:
    """Resta la fuga entre canales del ADC: dst ← dst − k(t)·src, con ambas señales en la banda EMG.

    modo "adaptive" (por defecto): k se estima por mínimos cuadrados en cada ventana de 0.5 s (cov/var),
    se limita a [0, k_max] y se interpola muestra a muestra. La fuga aparente cambia con la amplitud
    (S01: k ≈ 0.10 en reposo, donde domina el ruido propio del ADC de ch1, y ≈ 0.22 en las sentadillas),
    por eso un k fijo sobrecorrige en reposo. Un número fijo usa ese k en toda la grabación.
    Solo se corrige el componente de la banda 10–450 Hz; la línea base (DC) de dst no se toca.
    """
    from scipy import signal as _sig

    info: dict = {}
    if not xcfg:
        return raw, info
    raw = raw.copy()
    sos = _sig.butter(4, [10, min(450, 0.45 * fs)], btype="bandpass", fs=fs, output="sos")
    for key, (src, dst) in {"ch2_from_ch1": ("ch1", "ch2"), "ch1_from_ch2": ("ch2", "ch1")}.items():
        mode = xcfg.get(key)
        if mode is None or src not in raw or dst not in raw:
            continue
        x = _sig.sosfiltfilt(sos, raw[src].to_numpy(float) - raw[src].mean())
        y = raw[dst].to_numpy(float)
        yb = _sig.sosfiltfilt(sos, y - y.mean())
        k_max = float(xcfg.get("k_max", 0.5))
        if mode in ("auto", "adaptive"):
            n = int(fs * float(xcfg.get("window_s", 0.5)))
            m = len(x) // n
            X, Y = x[:m * n].reshape(m, n), yb[:m * n].reshape(m, n)
            kw = np.clip((X * Y).sum(1) / np.maximum((X * X).sum(1), 1e-12), 0, k_max)
            centers = (np.arange(m) + 0.5) * n
            k_t = np.interp(np.arange(len(x)), centers, kw)
        else:
            kw = np.array([float(mode)])
            k_t = np.full(len(x), float(mode))
        y_new = y - k_t * x
        info[key] = dict(mode="adaptive" if mode in ("auto", "adaptive") else "fixed",
                         k_median=float(np.median(kw)), k_p95=float(np.percentile(kw, 95)),
                         var_removed_pct=float(100 * (1 - np.var(yb - k_t * x) / np.var(yb))))
        raw[dst] = np.round(y_new).astype(raw[dst].dtype)
    return raw, info


def _deep_update(base: dict, upd: dict) -> dict:
    for k, v in upd.items():
        if isinstance(v, dict) and isinstance(base.get(k), dict):
            _deep_update(base[k], v)
        else:
            base[k] = v
    return base


def run_pipeline(session_dir, method=None, segmentation=None,
                 channels=None, protocol_path=None, devices_path=None, make_figures=True, verbose=True) -> dict:
    log = print if verbose else (lambda *a, **k: None)
    cfg = yaml.safe_load(Path(protocol_path or REPO / "config" / "protocol_squat.yaml").read_text())
    devices = yaml.safe_load(Path(devices_path or REPO / "config" / "devices.yaml").read_text())
    sess = load_session(session_dir)
    override = sess.folder / "protocol_override.yaml"  # Ajustes solo para esta sesión
    if override.exists():
        _deep_update(cfg, yaml.safe_load(override.read_text()) or {})
        log(f"Ajustes de sesión aplicados: {override.name}")
    out_dir = layout.processed_emg_dir(sess.folder)
    tab_dir, fig_dir = layout.out_dirs(out_dir)
    warnings: list[str] = []
    cm = CircuitModel.from_devices(devices, sess.os_factor)
    if not cm.measured:
        warnings.append("Escala NOMINAL (v_per_count/gain_total sin medir): los mV son aproximados; los % no cambian")

    muscles = {ch: m for ch, m in cfg["muscles"].items() if ch in sess.channels}
    if channels:
        muscles = {ch: m for ch, m in muscles.items() if ch in channels}
    if not muscles:
        raise ValueError(f"ningún canal para procesar (en la sesión: {sess.channels})")
    log(f"Sesión {sess.folder.name}: {len(sess.raw) / sess.fs:.1f} s, canales {', '.join(f'{c}={m}' for c, m in muscles.items())}")
    sess.raw, xtalk = correct_crosstalk(sess.raw, sess.fs, devices.get("adc", {}).get("crosstalk"))
    for key, v in xtalk.items():
        log(f"Fuga entre canales {key} ({v['mode']}): k mediana {v['k_median']:.3f}, p95 {v['k_p95']:.3f}; "
            f"se quita {v['var_removed_pct']:.1f} % de la varianza de la banda EMG")
        chans = [Channel(ch, m, sess, cm, cfg) for ch, m in muscles.items()]
    ref_ch = chans[0]
    stages = sess.stage_windows()
    if not stages:
        warnings.append("events.csv no tiene etapas marcadas (<ETAPA>_START/_END)")

    # --- Repeticiones -----------------------------------------------------------------------
    roles = _stage_roles(sess)
    series_windows = sorted(((k, w) for k, w in stages.items() if _is_task(k, roles["task"])), key=lambda kv: kv[1][0])
    series_marked = bool(series_windows)
    if not series_windows:
        series_windows = [("SERIE_1", (float(sess.t[0]), float(sess.t[-1])))]
        warnings.append("No hay etapas de tarea marcadas: se busca repeticiones en toda la grabación")
    seg_method = segmentation or cfg.get("segmentation_priority", ["emg_peaks"])[0]
    if seg_method not in ("emg_peaks", "metronome"):
        raise ValueError(f"método de segmentación desconocido: {seg_method}")
    reps, rep_s = _segment(series_windows, seg_method, cfg, ref_ch, sess, limit_reps=series_marked)
    log(f"Repeticiones: {len(reps)} (método {seg_method})")

    # --- Exclusión --------------------------------------------------------------------------
    exc = cfg.get("exclusion", {})
    sat_lo, sat_hi = devices["adc"]["saturation"]["low_count_raw"], devices["adc"]["saturation"]["high_count_raw"]
    sat_mask = np.zeros(len(sess.t), bool)
    for c in chans:
        sat_mask |= (c.counts < sat_lo) | (c.counts > sat_hi)
    dt = np.diff(sess.t)
    gap_times = sess.t[:-1][dt > exc.get("max_gap_ms", 20) / 1e3]
    med_dur = np.median([r.duration for r in reps]) if reps else np.nan
    rep_info = []
    for r in reps:
        reasons = []
        m = (sess.t >= r.t_start) & (sess.t < r.t_end)
        if exc.get("saturation", True) and sat_mask[m].any():
            reasons.append("saturacion")
        if np.any((gap_times >= r.t_start) & (gap_times < r.t_end)):
            reasons.append("hueco")
        if exc.get("max_duration_dev_frac") and abs(r.duration - med_dur) > exc["max_duration_dev_frac"] * med_dur:
            reasons.append("duracion")
        rep_info.append(dict(series=r.series, rep=r.rep, t_start=r.t_start, t_end=r.t_end,
                             duration_s=r.duration, source=r.source,
                             valid=not reasons, exclusion=";".join(reasons)))
    reps_df = pd.DataFrame(rep_info)
    n_valid = int(reps_df["valid"].sum()) if len(reps_df) else 0
    log(f"Repeticiones válidas: {n_valid}/{len(reps)}")

    # --- Características por fase y normalización ---------------------------------------------
    phases = cfg["phases"]
    mdf_band = tuple(cfg["processing"]["mdf"]["band_hz"])
    rows, refs = [], {}
    stage_map = _stage_event_map(cfg)
    mvc_cfg = cfg.get("normalization", {}).get("mvc", {})
    mvc_events = roles["mvc"] if sess.meta.get("protocol_template") else [stage_map.get(mvc_cfg.get("stage", "mvc"), "MVC")]
    mvc_win = next((stages[e] for e in mvc_events if e in stages), None)
    method_req = method or cfg.get("normalization", {}).get("method", "mean_valid_peaks")
    for c in chans:
        peaks_valid = []
        for r, info in zip(reps, rep_info):
            st = ft.rms_stats(c.t_rms, c.rms, r.t_start, r.t_end)
            if info["valid"]:
                peaks_valid.append(st["rms_max"])
            for name, a, b in sg.split_phases(r, phases):
                s = ft.rms_stats(c.t_rms, c.rms, a, b)
                m = (sess.t >= a) & (sess.t < b)
                rows.append(dict(muscle=c.muscle, series=r.series, rep=r.rep, phase=name,
                                 rms_mean_mv=s["rms_mean"], rms_max_mv=s["rms_max"],
                                 mdf_hz=ft.median_frequency(c.y[m], sess.fs, mdf_band),
                                 n_windows=s["n_windows"], valid=info["valid"]))
        all_refs = nz.references(c.t_rms, c.rms, peaks_valid, mvc_win, mvc_cfg.get("discard_edges_s", 1.0))
        used, val = nz.choose(all_refs, method_req)
        if used != method_req:
            warnings.append(f"{c.muscle}: normalización '{method_req}' no disponible; se usa '{used}'")
        refs[c.muscle] = dict(method=used, value_mv=val, all_mv=all_refs, n_valid_reps=len(peaks_valid))
    feat = pd.DataFrame(rows, columns=["muscle", "series", "rep", "phase", "rms_mean_mv", "rms_max_mv",
                                       "mdf_hz", "n_windows", "valid"])
    ref_val = feat["muscle"].map(lambda m: refs[m]["value_mv"] or np.nan)
    feat.insert(5, "rms_mean_pct", 100 * feat["rms_mean_mv"] / ref_val)
    feat.insert(6, "rms_max_pct", 100 * feat["rms_max_mv"] / ref_val)

    # --- Resumen por etapa ------------------------------------------------------------------
    stage_rows = []
    for stage, (a, b) in sorted(stages.items(), key=lambda kv: kv[1][0]):
        for c in chans:
            s = ft.rms_stats(c.t_rms, c.rms, a, b)
            m = (sess.t >= a) & (sess.t < b)
            ref = refs[c.muscle]["value_mv"]
            stage_rows.append(dict(stage=stage, muscle=c.muscle, t_start_s=a, t_end_s=b, duration_s=b - a,
                                   rms_mean_mv=s["rms_mean"], rms_max_mv=s["rms_max"],
                                   rms_mean_pct=100 * s["rms_mean"] / ref if ref else np.nan,
                                   mdf_hz=ft.median_frequency(c.y[m], sess.fs, mdf_band),
                                   saturated_frac=float(sat_mask[m].mean()) if m.any() else np.nan))
    corr_rows = []
    if len(chans) == 2:  # Correlación entre canales por etapa (detecta artefacto común o cruce)
        for stage, (a, b) in sorted(stages.items(), key=lambda kv: kv[1][0]):
            m = (sess.t >= a) & (sess.t < b)
            if m.sum() > 100:
                corr_rows.append(dict(stage=stage, pair=f"{chans[0].muscle}-{chans[1].muscle}",
                                      r=float(np.corrcoef(chans[0].y[m], chans[1].y[m])[0, 1])))
    corr_df = pd.DataFrame(corr_rows, columns=["stage", "pair", "r"])
    stages_df = pd.DataFrame(stage_rows, columns=["stage", "muscle", "t_start_s", "t_end_s", "duration_s",
                                                  "rms_mean_mv", "rms_max_mv", "rms_mean_pct", "mdf_hz",
                                                  "saturated_frac"])

    # --- Latencias de inicio ----------------------------------------------------------------
    onset_cfg = cfg["onset"]
    onset_rows = []
    for c in chans:
        (ra, rb), base_src = _rest_window(sess, c)
        mr = (sess.t >= ra) & (sess.t <= rb)
        thr = ft.onset_threshold(c.env_onset[mr], onset_cfg["k_sd"])
        for r, info in zip(reps, rep_info):
            t_on, status = ft.detect_onset_status(sess.t, c.env_onset, thr, r.t_start - 0.5, r.t_end,
                                                  onset_cfg["min_duration_ms"] / 1e3)
            onset_rows.append(dict(muscle=c.muscle, series=r.series, rep=r.rep,
                                   latency_s_from_rep_start=None if t_on is None else t_on - r.t_start,
                                   onset_t_s=t_on, onset_status=status, threshold_mv=thr, baseline=base_src,
                                   latency_ref=f"rep_start ({r.source})", valid=info["valid"]))
    onsets = pd.DataFrame(onset_rows)
    if len(onsets):
        n_ok = int((onsets["onset_status"] == "ok").sum())
        if n_ok < len(onsets):
            warnings.append(f"Latencia medible en {n_ok}/{len(onsets)} repeticiones; el resto: "
                            + ", ".join(f"{k} ({v})" for k, v in
                                        onsets.loc[onsets["onset_status"] != "ok", "onset_status"]
                                        .value_counts().items()))

    # --- Estadística descriptiva por fase ---------------------------------------------------
    v = feat[feat["valid"]]
    stats = (v.groupby(["muscle", "phase"], sort=False)
             .agg(n=("rms_mean_pct", "count"), rms_mean_pct_mean=("rms_mean_pct", "mean"),
                  rms_mean_pct_sd=("rms_mean_pct", "std"), rms_mean_pct_median=("rms_mean_pct", "median"),
                  rms_mean_mv_mean=("rms_mean_mv", "mean"), rms_mean_mv_sd=("rms_mean_mv", "std"),
                  mdf_hz_mean=("mdf_hz", "mean"))
             .reset_index())

    # --- Escribir -----------------------------------------------------------------------------
    feat.to_csv(tab_dir / "features_phase.csv", index=False, float_format="%.4f")
    onsets.to_csv(tab_dir / "onsets.csv", index=False, float_format="%.4f")
    stages_df.to_csv(tab_dir / "summary_stages.csv", index=False, float_format="%.4f")
    stats.to_csv(tab_dir / "stats_by_phase.csv", index=False, float_format="%.4f")
    reps_df.to_csv(tab_dir / "reps.csv", index=False, float_format="%.4f")
    corr_df.to_csv(tab_dir / "correlacion_canales.csv", index=False, float_format="%.3f")
    from .figures import activation_curves

    activation_curves(sess, chans, reps_df, refs).to_csv(tab_dir / "patron_activacion.csv", index=False,
                                                         float_format="%.3f")
    (out_dir / "reference.json").write_text(json.dumps(refs, indent=2, ensure_ascii=False))
    meta = dict(session=str(sess.folder), segmentation=seg_method, n_reps=len(reps), n_valid_reps=n_valid,
                rep_duration_s=rep_s, scale=asdict(cm), uv_per_count=cm.uv_per_count, band_hz=ref_ch.band,
                warnings=warnings, crosstalk=xtalk, protocol_version=cfg.get("protocol_version"))
    (out_dir / "pipeline.json").write_text(json.dumps(meta, indent=2, ensure_ascii=False, default=str))

    if make_figures:
        from .figures import emg_figures

        for f in fig_dir.glob("*.png"):  # Evita figuras viejas con otro nombre
            f.unlink()
        emg_figures(fig_dir, sess, chans, stages, reps_df, feat, onsets, stages_df, refs,
                    [p["name"] for p in phases], mdf_band, phases)
    from .report import write_emg_summary, write_overview, write_readme

    write_emg_summary(sess.folder)
    write_overview(sess.folder)
    write_readme(sess.folder)

    for w in warnings:
        log(f"⚠ {w}")
    log(f"Resultados en {out_dir}")
    return dict(out_dir=out_dir, features=feat, onsets=onsets, stages=stages_df, stats=stats, reps=reps_df,
                refs=refs, meta=meta)
