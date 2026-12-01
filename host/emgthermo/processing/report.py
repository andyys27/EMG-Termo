"""Índice de resultados de una sesión: processed/README.md (lo regeneran los scripts de análisis)."""
from __future__ import annotations

from pathlib import Path

from ..core import layout

DESCRIPTIONS = {
    "qc/qc_report.json": "Control de calidad: pérdida de tramas, huecos, ruido en reposo, saturación",
    "emg/reference.json": "Referencias de normalización por músculo (mvc, max_rms, mean_valid_peaks) y la usada",
    "emg/pipeline.json": "Parámetros y advertencias de la corrida",
    "emg/tablas/summary_stages.csv": "RMS, %referencia y MDF por etapa y músculo",
    "emg/tablas/reps.csv": "Repeticiones detectadas, duración y motivo de exclusión",
    "emg/tablas/features_phase.csv": "RMS y MDF por repetición y fase (inicio, pico, recuperación)",
    "emg/tablas/stats_by_phase.csv": "Media ± DE por músculo y fase (repeticiones válidas)",
    "emg/tablas/onsets.csv": "Latencia de inicio por repetición",
    "emg/figuras/01_registro_completo.png": "Registro completo: cruda, filtrada, rectificada + envolvente, RMS",
    "emg/figuras/02_serie1_repeticiones_fases.png": "Acercamiento a la serie 1 con repeticiones y fases",
    "emg/figuras/03_rms_por_etapa.png": "RMS medio ± DE por etapa (mV y %)",
    "emg/figuras/04_rms_por_fase.png": "Diagrama de caja del RMS por fase",
    "emg/figuras/05_rms_por_fase_y_serie.png": "RMS por fase y serie",
    "emg/figuras/06_patron_activacion_repeticion.png": "Envolvente promedio por repetición (0–100 %), VL vs BF",
    "emg/figuras/07_espectro_por_etapa.png": "Densidad espectral y MDF por etapa",
    "emg/figuras/08_mdf_fatiga.png": "MDF por repetición y su tendencia en cada serie (fatiga)",
    "emg/figuras/09_latencia_inicio.png": "Latencia de inicio por serie (o por qué no es medible)",
    "thermal/tablas/roi_stats.csv": "Temperatura media, máx., mín., DE por captura y ROI (con corrimiento de alineación)",
    "thermal/tablas/delta_t.csv": "ΔT de cada ROI respecto a la referencia",
    "thermal/figuras/01_montaje_roi.png": "Las 7 capturas con las ROI alineadas",
    "thermal/figuras/02_delta_t.png": "ΔT por ROI a lo largo de los momentos T1–T7",
    "integrado/emg_vs_temperatura.csv": "ΔT del VL en cada momento junto a la activación EMG de la etapa previa",
    "integrado/emg_vs_temperatura.png": "Dispersión ΔT vs RMS/MDF de la etapa",
    "RESUMEN_GENERAL.md": "Resumen general: hipótesis, tablas principales y observaciones",
    "emg/RESUMEN_EMG.md": "Resumen EMG: QC, normalización, etapas, fases, latencias, hipótesis",
    "thermal/RESUMEN_TERMOGRAFIA.md": "Resumen térmico con observaciones de cada captura",
    "emg/tablas/correlacion_canales.csv": "Correlación entre canales por etapa (artefacto común)",
    "emg/tablas/patron_activacion.csv": "Envolvente media ± DE por repetición (0–100 %), por músculo y serie",
    "thermal/tablas/capturas.csv": "Por captura: alineación y zonas más caliente y más fría de la piel",
}


def write_readme(session: str | Path) -> Path:
    base = Path(session) / layout.PROCESSED_DIR
    base.mkdir(parents=True, exist_ok=True)
    lines = [f"# Resultados de {Path(session).name}", "",
             "Generado por `analysis/run_emg_pipeline.py` y `analysis/run_thermal_analysis.py`.", ""]
    section = None
    for f in sorted(p for p in base.rglob("*") if p.is_file() and p.name != "README.md"):
        rel = f.relative_to(base).as_posix()
        top = rel.split("/")[0]
        if top != section:
            section = top
            lines += ["", f"## {top}/", "", "| Archivo | Contenido |", "| --- | --- |"]
        desc = DESCRIPTIONS.get(rel, "Vista previa de la captura con cuadrícula y ROI" if "/previews/" in rel else "")
        lines.append(f"| `{rel}` | {desc} |")
    out = base / "README.md"
    out.write_text("\n".join(lines) + "\n")
    return out


# ================================================================================================
# Resúmenes en Markdown (processed/RESUMEN_GENERAL.md, emg/RESUMEN_EMG.md, thermal/RESUMEN_TERMOGRAFIA.md)
# Las observaciones salen de reglas sobre los resultados; no sustituyen la revisión de las figuras.
# ================================================================================================
import json  # noqa: E402

import numpy as np  # noqa: E402
import pandas as pd  # noqa: E402
import yaml  # noqa: E402

REPO = Path(__file__).resolve().parents[3]


def _f(x, nd=2, unit=""):
    try:
        return "—" if x is None or not np.isfinite(float(x)) else f"{float(x):.{nd}f}{unit}"
    except (TypeError, ValueError):
        return str(x)


def _table(df: pd.DataFrame, fmt: dict | None = None) -> str:
    fmt = fmt or {}
    head = "| " + " | ".join(map(str, df.columns)) + " |"
    sep = "| " + " | ".join("---" for _ in df.columns) + " |"
    rows = ["| " + " | ".join(fmt[c](v) if c in fmt else (_f(v) if isinstance(v, float) else str(v))
                                for c, v in r.items()) + " |" for _, r in df.iterrows()]
    return "\n".join([head, sep, *rows])


def _read(p: Path) -> pd.DataFrame | None:
    return pd.read_csv(p) if p.exists() else None


def _protocol() -> dict:
    try:
        return yaml.safe_load((REPO / "config" / "protocol_squat.yaml").read_text())
    except Exception:  # noqa: BLE001
        return {}


# --- EMG -----------------------------------------------------------------------------------------
def _emg_findings(session: Path) -> dict:
    """Datos y veredictos EMG que usan el resumen EMG y el general."""
    d = layout.processed_emg_dir(session)
    tab = d / "tablas"
    st, reps, feat, ons = (_read(tab / n) for n in
                           ("summary_stages.csv", "reps.csv", "features_phase.csv", "onsets.csv"))
    corr = _read(tab / "correlacion_canales.csv")
    refs = json.loads((d / "reference.json").read_text()) if (d / "reference.json").exists() else {}
    if st is None or feat is None:
        return {}
    out = dict(st=st, reps=reps, feat=feat, ons=ons, corr=corr, refs=refs, obs=[], hyp=[])
    v = feat[feat["valid"]]
    muscles = list(dict.fromkeys(st["muscle"]))
    # Hipótesis 1: VL mayor en el pico que en inicio/recuperación y que en reposo
    if "VL" in muscles and len(v):
        ph = v[v["muscle"] == "VL"].groupby("phase")["rms_mean_pct"].mean()
        rest = st[(st["muscle"] == "VL") & (st["stage"] == "REST")]["rms_mean_pct"]
        rest = float(rest.iloc[0]) if len(rest) else np.nan
        ok = ("pico" in ph and ph["pico"] > ph.drop("pico").max() and ph["pico"] > rest)
        out["hyp"].append(("RMS del VL mayor en el pico que en inicio, recuperación y reposo",
                           "se cumple" if ok else "no se cumple",
                           ", ".join(f"{k} {ph[k]:.1f} %" for k in ph.index) + f"; reposo {rest:.1f} %"))
    # Hipótesis 2: BF con menor activación que VL
    if {"VL", "BF"} <= set(muscles):
        g = st[st["stage"].str.startswith("SERIE")].groupby("muscle")["rms_mean_mv"].mean()
        r_series = corr[corr["stage"].str.startswith("SERIE")]["r"].mean() if corr is not None and len(corr) else np.nan
        verdict = "se cumple en mV" if g["BF"] < g["VL"] else "no se cumple"
        if np.isfinite(r_series) and r_series > 0.9:
            verdict += " (no concluyente: artefacto común en ambos canales)"
        out["hyp"].append(("BF con menor activación que el VL (co-contracción)", verdict,
                           f"RMS medio en las series: VL {g['VL']:.3f} mV, BF {g['BF']:.3f} mV; "
                           f"r entre canales en las series {r_series:.2f}"))
    # Hipótesis 3: MDF disminuye de una serie a otra
    mdf = v.groupby(["muscle", "series"])["mdf_hz"].mean().unstack()
    for m in mdf.index:
        s = mdf.loc[m].dropna()
        if len(s) >= 2:
            dec = bool(np.all(np.diff(s.to_numpy()) < 0))
            out["hyp"].append((f"MDF del {m} disminuye de serie a serie (fatiga)",
                               "se cumple" if dec else "no se cumple",
                               " → ".join(f"S{int(k)} {x:.1f} Hz" for k, x in s.items())))
    # Hipótesis 4: en el enfriamiento el RMS vuelve hacia el reposo
    for m in muscles:
        g = st[st["muscle"] == m].set_index("stage")["rms_mean_mv"]
        if {"REST", "RECOVERY"} <= set(g.index):
            ser = g[g.index.str.startswith("SERIE")].mean()
            ok = abs(g["RECOVERY"] - g["REST"]) < 0.2 * abs(ser - g["REST"])
            out["hyp"].append((f"RMS del {m} regresa al reposo en el enfriamiento",
                               "se cumple" if ok else "no se cumple",
                               f"reposo {g['REST']:.4f}, series {ser:.4f}, enfriamiento {g['RECOVERY']:.4f} mV"))
    # Observaciones automáticas
    if ons is not None and "onset_status" in ons:
        vo = ons[ons["valid"]]
        n_ok = int((vo["onset_status"] == "ok").sum())
        if n_ok < len(vo):
            out["obs"].append(f"Latencia de inicio medible en {n_ok} de {len(vo)} casos (repeticiones válidas × "
                              "músculos): la envolvente no baja del umbral entre repeticiones consecutivas.")
    meta_p = d / "pipeline.json"
    xt = json.loads(meta_p.read_text()).get("crosstalk", {}) if meta_p.exists() else {}
    for key, x in xt.items():
        src, dst = ("ch1", "ch2") if key == "ch2_from_ch1" else ("ch2", "ch1")
        msg = (f"Se corrigió la fuga del ADC de {src} hacia {dst} ({x['mode']}, k mediana "
               f"{x['k_median']:.3f}, p95 {x['k_p95']:.3f}): en la banda EMG quitó el "
               f"{x['var_removed_pct']:.1f} % de la varianza de {dst}.")
        if x["var_removed_pct"] >= 10:
            msg += f" Sin esta corrección {dst} seguía en buena parte a {src} durante las sentadillas."
        else:
            msg += " La fuga fue despreciable: los canales ya eran independientes."
        out["obs"].append(msg)
    for m, r in refs.items():
        allr = r.get("all_mv", {})
        if allr.get("mvc") and allr.get("mean_valid_peaks") and allr["mvc"] < allr["mean_valid_peaks"]:
            out["obs"].append(f"{m}: el RMS de la CVM ({allr['mvc']:.3f} mV) es menor que el de los picos de las "
                              f"sentadillas ({allr['mean_valid_peaks']:.3f} mV); la CVM no sirve como referencia "
                              f"(se usa `{r.get('method')}`).")
    if corr is not None and len(corr):
        for _, r in corr.iterrows():
            if r["stage"].startswith("SERIE") and r["r"] > 0.9:
                out["obs"].append(f"{r['stage']}: correlación entre canales r = {r['r']:.2f}; en reposo es "
                                  f"{corr.loc[corr['stage'] == 'REST', 'r'].mean():.2f}. Durante el ejercicio "
                                  "ambos canales están dominados por la misma componente (artefacto de movimiento "
                                  "o de cables), no por la actividad propia de cada músculo.")
                break
    if reps is not None and len(reps):
        bad = reps[~reps["valid"]]
        if len(bad):
            why = bad["exclusion"].fillna("").str.split(";").explode().value_counts()
            out["obs"].append(f"{len(bad)} de {len(reps)} repeticiones excluidas: "
                              + ", ".join(f"{k} ({n})" for k, n in why.items() if k) + ".")
        per = reps.groupby("series").size()
        n_target = _protocol().get("exercise", {}).get("reps_per_series")
        if n_target and (per < n_target).any():
            out["obs"].append("Repeticiones detectadas por serie: "
                              + ", ".join(f"S{k} {n}" for k, n in per.items())
                              + f" (protocolo: {n_target}). Revisar la figura 02 por repeticiones fusionadas.")
        dur = reps["duration_s"].median()
        out["obs"].append(f"Duración mediana de la repetición: {dur:.2f} s (protocolo: 4 s con metrónomo a 60 bpm).")
    return out


def write_emg_summary(session: str | Path) -> Path | None:
    session = Path(session)
    F = _emg_findings(session)
    if not F:
        return None
    d = layout.processed_emg_dir(session)
    qc = json.loads(layout.qc_report_path(session).read_text()) if layout.qc_report_path(session).exists() else {}
    meta = json.loads((d / "pipeline.json").read_text()) if (d / "pipeline.json").exists() else {}
    L = [f"# Resumen EMG: {session.name}", ""]
    L += ["## Grabación y control de calidad", "",
          f"- Duración: {_f(qc.get('duration_s'), 1, ' s')}; veredicto del QC: **{qc.get('verdict', '—')}**.",
          f"- Segmentación: `{meta.get('segmentation')}`; banda {meta.get('band_hz')} Hz; "
          f"amplitudes en **mV referidos al electrodo** (escala {'medida' if qc.get('scale_measured') else 'NOMINAL'}).", ""]
    checks = qc.get("checks", {})
    if checks:
        L += [_table(pd.DataFrame([{"chequeo": k, "valor": json.dumps(c.get("value"), ensure_ascii=False)
                                    if isinstance(c.get("value"), dict) else c.get("value"),
                                    "estado": c.get("status"), "nota": c.get("note", "")}
                                   for k, c in checks.items()])), ""]
    L += ["## Normalización", ""]
    L += [_table(pd.DataFrame([{"músculo": m, "método usado": r["method"], "referencia (mV)": r["value_mv"],
                                **{f"{k} (mV)": x for k, x in r.get("all_mv", {}).items()},
                                "reps válidas": r.get("n_valid_reps")} for m, r in F["refs"].items()]),
                  {c: (lambda x: _f(x, 4)) for c in ["referencia (mV)", "mvc (mV)", "max_rms (mV)",
                                                      "mean_valid_peaks (mV)"]}), ""]
    st = F["st"][["stage", "muscle", "duration_s", "rms_mean_mv", "rms_max_mv", "rms_mean_pct", "mdf_hz"]].copy()
    st.columns = ["etapa", "músculo", "duración (s)", "RMS medio (mV)", "RMS máx (mV)", "% ref", "MDF (Hz)"]
    L += ["## Por etapa", "", _table(st, {"RMS medio (mV)": lambda x: _f(x, 4), "RMS máx (mV)": lambda x: _f(x, 4),
                                          "duración (s)": lambda x: _f(x, 1), "MDF (Hz)": lambda x: _f(x, 1)}), ""]
    v = F["feat"][F["feat"]["valid"]]
    ph = (v.groupby(["muscle", "series", "phase"], sort=False)
          .agg(n=("rms_mean_pct", "size"), rms_pct=("rms_mean_pct", "mean"), rms_pct_sd=("rms_mean_pct", "std"),
               rms_mv=("rms_mean_mv", "mean"), mdf=("mdf_hz", "mean")).reset_index())
    ph.columns = ["músculo", "serie", "fase", "n", "RMS % ref", "DE", "RMS (mV)", "MDF (Hz)"]
    L += ["## Por fase y serie (repeticiones válidas)", "",
          _table(ph, {"RMS (mV)": lambda x: _f(x, 4), "MDF (Hz)": lambda x: _f(x, 1), "RMS % ref": lambda x: _f(x, 1),
                      "DE": lambda x: _f(x, 1)}), ""]
    if F["ons"] is not None and len(F["ons"]):
        ons = F["ons"][F["ons"]["valid"]]
        ok = ons[ons.get("onset_status", "ok") == "ok"] if "onset_status" in ons else ons
        L += ["## Latencia de inicio", "", "Desde el inicio de cada repetición detectada en el EMG (no hay marcas "
              "del metrónomo). Solo es medible si la envolvente está por debajo del umbral al empezar la "
              "ventana de búsqueda (0.5 s antes de la repetición).", ""]
        if "onset_status" in ons:
            cnt = ons.groupby(["muscle", "onset_status"]).size().unstack(fill_value=0).reset_index()
            L += [_table(cnt.rename(columns={"muscle": "músculo"})), ""]
        if len(ok):
            lat = ok.groupby(["muscle", "series"])["latency_s_from_rep_start"].agg(
                ["count", "median", "mean", "std"]).reset_index()
            lat[["median", "mean", "std"]] *= 1e3
            lat.columns = ["músculo", "serie", "n", "mediana (ms)", "media (ms)", "DE (ms)"]
            L += [_table(lat, {c: (lambda x: _f(x, 0)) for c in ["mediana (ms)", "media (ms)", "DE (ms)"]}), ""]
        else:
            L += ["**No medible en ninguna repetición válida.**", ""]
    if F["corr"] is not None and len(F["corr"]):
        L += ["## Correlación entre canales por etapa", "", _table(F["corr"]), ""]
    L += ["## Hipótesis", "", _table(pd.DataFrame(F["hyp"], columns=["hipótesis", "resultado", "datos"])), ""]
    L += ["## Observaciones", ""] + [f"- {o}" for o in F["obs"]] + [""]
    figs = sorted((d / "figuras").glob("*.png"))
    L += ["## Figuras", ""] + [f"- [{p.stem}](figuras/{p.name}): {DESCRIPTIONS.get('emg/figuras/' + p.name, '')}"
                               for p in figs] + [""]
    out = d / "RESUMEN_EMG.md"
    out.write_text("\n".join(L))
    return out


# --- Termografía ---------------------------------------------------------------------------------
def _capture_context(session: Path, t_pc: float) -> str:
    """Etapa anterior y siguiente a la hora de la captura según events.csv."""
    ev = _read(session / "events.csv")
    if ev is None or not np.isfinite(t_pc):
        return "—"
    ev = ev[ev["event"].str.endswith(("_START", "_END"))].sort_values("t_pc_s")
    before = ev[ev["t_pc_s"] <= t_pc].tail(1)
    after = ev[ev["t_pc_s"] > t_pc].head(1)
    parts = []
    if len(before):
        parts.append(f"{t_pc - before['t_pc_s'].iloc[0]:.1f} s después de {before['event'].iloc[0]}")
    if len(after):
        parts.append(f"{after['t_pc_s'].iloc[0] - t_pc:.1f} s antes de {after['event'].iloc[0]}")
    return "; ".join(parts)


def _thermal_findings(session: Path) -> dict:
    tab = layout.processed_thermal_dir(session) / "tablas"
    stats, delta, caps = (_read(tab / n) for n in ("roi_stats.csv", "delta_t.csv", "capturas.csv"))
    if stats is None or delta is None:
        return {}
    rois_cfg = json.loads((REPO / "config" / "thermal_rois.json").read_text())
    ref = rois_cfg.get("delta_reference", "T1")
    out = dict(stats=stats, delta=delta, caps=caps, ref=ref, hyp=[], obs=[])
    piv = delta.pivot_table(index="moment", columns="roi", values="delta_c")
    if "VL" in piv:
        post = [m for m in ("T6", "T7") if m in piv.index]
        if post:
            dvl = piv.loc[post, "VL"].mean()
            dct = piv.loc[post, "control"].mean() if "control" in piv else np.nan
            rel = dvl - dct if np.isfinite(dct) else dvl
            verdict = "se cumple" if rel > 0.3 else ("no se cumple" if rel < 0 else "no concluyente")
            out["hyp"].append(("La piel sobre el VL se calienta después de las sentadillas respecto al reposo inicial",
                               verdict, f"ΔT VL en {'/'.join(post)} {dvl:+.2f} °C; control {dct:+.2f} °C; "
                                        f"VL − control {rel:+.2f} °C"))
            if np.isfinite(dct) and np.sign(dvl) == np.sign(dct) and abs(dvl - dct) < 0.3:
                out["obs"].append("El VL y el muslo de control cambian casi igual: el cambio parece general "
                                  "(sala, aclimatación) y no un efecto local del ejercicio.")
    t1t2 = delta[(delta["moment"].isin(["T1", "T2"]))].pivot_table(index="moment", columns="roi", values="mean_c")
    if {"T1", "T2"} <= set(t1t2.index):
        rep = (t1t2.loc["T2"] - t1t2.loc["T1"]).abs().max()
        out["obs"].append(f"T1 y T2 (ambas en reposo) difieren como máximo {rep:.2f} °C entre ROI: estimación "
                          "aproximada de la repetibilidad entre capturas.")
    return out


def write_thermal_summary(session: str | Path) -> Path | None:
    session = Path(session)
    F = _thermal_findings(session)
    if not F:
        return None
    d = layout.processed_thermal_dir(session)
    proto = _protocol()
    when = {m["name"]: m.get("when", "") for m in proto.get("thermal", {}).get("moments", [])}
    idx = _read(layout.thermal_dir(session) / layout.THERMAL_INDEX)
    t0 = json.loads((session / "session.json").read_text()).get("t0_pc_us", 0) / 1e6 \
        if (session / "session.json").exists() else 0.0
    stats, delta, caps = F["stats"], F["delta"], F["caps"]
    cam = proto.get("thermal", {})
    L = [f"# Resumen de termografía: {session.name}", "",
         f"- Cámara {cam.get('camera', '—')}, distancia {cam.get('distance_m', '—')} m, emisividad "
         f"{idx['emissivity'].iloc[0] if idx is not None and len(idx) else '—'}; vista(s) "
         f"{', '.join(sorted(stats['view'].unique()))}.",
         f"- ΔT respecto a **{F['ref']}**. Las ROI se definen sobre {F['ref']} y se desplazan en cada captura "
         "con la alineación por correlación de fase (pico < 0.05 = alineación poco confiable).",
         "- Las temperaturas son de la matriz exportada por AnalyzIR; los cambios menores a la exactitud de la "
         "cámara se interpretan solo como tendencia.", ""]
    piv = delta.pivot_table(index="moment", columns="roi", values="delta_c")
    piv = piv.loc[sorted(piv.index, key=lambda m: (len(m), m))].reset_index()
    L += ["## ΔT por ROI (°C)", "", _table(piv, {c: (lambda x: _f(x, 2)) for c in piv.columns if c != "moment"}), ""]
    L += ["## Hipótesis", "", _table(pd.DataFrame(F["hyp"], columns=["hipótesis", "resultado", "datos"])), ""]
    L += ["## Observaciones generales", ""] + [f"- {o}" for o in F["obs"]] + [""]
    L += ["## Capturas", ""]
    order = sorted(stats["moment"].unique(), key=lambda m: (len(m), m))
    for m in order:
        s = stats[stats["moment"] == m]
        c = caps[caps["moment"] == m].iloc[0] if caps is not None and (caps["moment"] == m).any() else None
        f = s["file"].iloc[0]
        t = float(s["t_pc_s"].iloc[0]) if pd.notna(s["t_pc_s"].iloc[0]) else np.nan
        L += [f"### {m}: {Path(f).name}", "",
              f"- Cuándo (protocolo): {when.get(m, '—')}.",
              f"- Hora en la sesión: {_f(t - t0, 1, ' s')} ({_capture_context(session, t)}).",
              f"- Alineación: corrimiento ({int(s['dx_px'].iloc[0]):+d}, {int(s['dy_px'].iloc[0]):+d}) px, "
              f"pico {_f(s['align_peak'].iloc[0], 3)}."]
        if c is not None:
            L += [f"- Piel: media {_f(c['skin_mean_c'], 2)} °C, rango {_f(c['skin_min_c'], 1)}–"
                  f"{_f(c['skin_max_c'], 1)} °C.",
                  f"- Zona más caliente: {c['hot_zone']} de la imagen (≈ x {c['hot_x']:.0f}, y {c['hot_y']:.0f}; "
                  f"{_f(c['hot_mean_c'], 1)} °C). Zona más fría: {c['cold_zone']} "
                  f"(≈ x {c['cold_x']:.0f}, y {c['cold_y']:.0f}; {_f(c['cold_mean_c'], 1)} °C)."]
        tab = s[["roi", "mean", "max", "min", "std", "n_px"]].merge(
            delta[delta["moment"] == m][["roi", "delta_c"]], on="roi", how="left")
        tab.columns = ["ROI", "media (°C)", "máx", "mín", "DE", "px", f"ΔT vs {F['ref']}"]
        L += ["", _table(tab, {"px": lambda x: str(int(x))}), ""]
        notes = []
        if c is not None and pd.notna(c.get("align_peak")) and c["align_peak"] < 0.05:
            notes.append("Alineación poco confiable: revisar en el montaje que las ROI caigan en su sitio.")
        for _, r in s.iterrows():
            if r["mean"] - r["min"] > 2.5:
                notes.append(f"ROI {r['roi']}: mínimo {r['min']:.1f} °C, muy por debajo de la media "
                             f"({r['mean']:.1f} °C); posible borde, electrodo o cable dentro de la ROI.")
        if idx is not None:
            n = idx.loc[idx["file"] == f, "note"]
            if len(n) and isinstance(n.iloc[0], str) and n.iloc[0].strip():
                notes.append(f"Nota del índice: {n.iloc[0]}")
        if c is not None and abs(c["dx_px"]) + abs(c["dy_px"]) > 15:
            notes.append("El encuadre se movió más de 15 px respecto a la referencia (cámara o postura).")
        L += [f"- {x}" for x in notes] + ([""] if notes else [])
        L += [f"![{m}](previews/preview_{Path(f).stem}.png)", ""]
    L += ["## Figuras", "", "- [Montaje con ROI](figuras/01_montaje_roi.png)", "- [ΔT por ROI](figuras/02_delta_t.png)",
          "- [EMG vs temperatura](../integrado/emg_vs_temperatura.png)", ""]
    out = d / "RESUMEN_TERMOGRAFIA.md"
    out.write_text("\n".join(L))
    return out


# --- General -------------------------------------------------------------------------------------
def write_overview(session: str | Path) -> Path:
    session = Path(session)
    E, T = _emg_findings(session), _thermal_findings(session)
    meta_p = session / "session.json"
    meta = json.loads(meta_p.read_text()) if meta_p.exists() else {}
    qc = json.loads(layout.qc_report_path(session).read_text()) if layout.qc_report_path(session).exists() else {}
    proto = _protocol()
    L = [f"# Resumen general: {session.name}", "",
         f"- Sujeto **{meta.get('subject', '—')}**, sesión del {str(meta.get('created', '—'))[:10]}; "
         f"protocolo `{proto.get('protocol_version', '—')}`.",
         f"- EMG: {meta.get('n_ch', '—')} canales a {meta.get('fs_hz', '—')} Hz, "
         f"{_f(qc.get('duration_s'), 1, ' s')}; QC **{qc.get('verdict', '—')}**. Amplitudes en mV referidos al electrodo.",
         ""]
    ev = _read(session / "events.csv")
    if ev is not None and ev["detail"].astype(str).str.contains("reconstruido").any():
        L += ["> Las marcas de etapas y termogramas de esta sesión se **reconstruyeron** después de la sesión a "
              "partir del EMG y del orden de las fotos (`events_original.csv` guarda las originales).", ""]
    hyp = (E.get("hyp", []) if E else []) + (T.get("hyp", []) if T else [])
    if hyp:
        L += ["## Hipótesis del protocolo", "", _table(pd.DataFrame(hyp, columns=["hipótesis", "resultado", "datos"])), ""]
    if E:
        st = E["st"]
        piv = st.pivot_table(index="stage", columns="muscle", values="rms_mean_mv", sort=False)
        piv = piv.loc[[s for s in st["stage"].drop_duplicates()]].reset_index()
        L += ["## EMG: RMS medio por etapa (mV)", "", _table(piv, {c: (lambda x: _f(x, 4)) for c in piv.columns
                                                                     if c != "stage"}), ""]
    if T:
        piv = T["delta"].pivot_table(index="moment", columns="roi", values="delta_c")
        piv = piv.loc[sorted(piv.index, key=lambda m: (len(m), m))].reset_index()
        L += [f"## Termografía: ΔT respecto a {T['ref']} (°C)", "",
              _table(piv, {c: (lambda x: _f(x, 2)) for c in piv.columns if c != "moment"}), ""]
    integ = _read(layout.processed_integrated_dir(session) / "emg_vs_temperatura.csv")
    if integ is not None:
        t = integ[["moment", "emg_stage", "delta_c", "rms_mean_mv", "rms_mean_pct", "mdf_hz"]].copy()
        t.columns = ["momento", "etapa EMG previa", "ΔT VL (°C)", "RMS VL (mV)", "RMS VL (% ref)", "MDF (Hz)"]
        L += ["## EMG y temperatura", "", _table(t, {"RMS VL (mV)": lambda x: _f(x, 4), "MDF (Hz)": lambda x: _f(x, 1),
                                                      "RMS VL (% ref)": lambda x: _f(x, 1)}), ""]
    obs = (E.get("obs", []) if E else []) + (T.get("obs", []) if T else [])
    L += ["## Observaciones principales", ""] + [f"- {o}" for o in obs] + [""]
    L += ["## Documentos", "", "- [Resumen EMG](emg/RESUMEN_EMG.md)",
          "- [Resumen de termografía (con cada captura)](thermal/RESUMEN_TERMOGRAFIA.md)",
          "- [Índice de archivos](README.md)", ""]
    out = session / layout.PROCESSED_DIR / "RESUMEN_GENERAL.md"
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text("\n".join(L))
    return out
