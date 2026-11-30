#!/usr/bin/env python3
"""Exporta los resultados agregados de una sesión al JSON que lee la app web (web/).

  python analysis/export_dashboard.py [--session data/S01_20261125_133815]

Escribe web/public/data/<sujeto>.json y actualiza web/public/data/index.json. Solo datos agregados y
codificados (tablas, curvas promedio, ΔT por ROI): nunca señales crudas ni termogramas, que se quedan
en la computadora del laboratorio (consentimiento: acceso restringido; resultados agrupados o codificados).
"""
from __future__ import annotations

import argparse
import json
import re
import sys
from pathlib import Path

import numpy as np
import pandas as pd
import yaml

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "host"))

from emgthermo.core import layout, session_meta  # noqa: E402
from emgthermo.processing.report import _emg_findings, _thermal_findings  # noqa: E402

OUT = REPO / "web" / "public" / "data"
STAGE_LABELS = {"REST": "Reposo", "MVC": "CVM", "PAUSA": "Descanso", "SERIE_1": "Serie 1", "SERIE_2": "Serie 2",
                "SERIE_3": "Serie 3", "RECOVERY": "Enfriamiento"}
MOMENT_WHEN = {"T1": "Antes del reposo", "T2": "Después del reposo", "T3": "Antes de la CVM",
               "T4": "Después de la CVM", "T5": "Antes de la serie 1", "T6": "Después de la serie 3",
               "T7": "Final del enfriamiento"}


# Nombres para mostrar; un músculo que no esté aquí se muestra con su código
MUSCLE_NAMES = {"VL": "Vasto lateral", "VM": "Vasto medial", "RF": "Recto femoral", "BF": "Bíceps femoral",
                "ST": "Semitendinoso", "GM": "Glúteo mayor", "GMED": "Glúteo medio", "TA": "Tibial anterior",
                "GL": "Gastrocnemio lateral", "GAS": "Gastrocnemio", "SOL": "Sóleo", "BB": "Bíceps braquial",
                "TB": "Tríceps braquial", "DA": "Deltoides anterior", "TRAP": "Trapecio", "ES": "Erector espinal"}
EXERCISES = {"partial_squat": "sentadilla parcial", "squat": "sentadilla", "lunge": "zancada", "jump": "salto",
             "gait": "marcha", "cycling": "pedaleo", "knee_extension": "extensión de rodilla"}
VIEWS = {"ANT": "vista anterior", "POS": "vista posterior", "LAT": "vista lateral"}


def stage_role(stage: str, template: dict | None) -> str:
    """Rol de la etapa: de la plantilla con que se capturó o, sin plantilla, por el nombre (protocolo v2.0)."""
    base = stage.split("#")[0]
    if template:
        for st in template.get("stages", []):
            if st["event"] == base:
                return st.get("role", "other")
    return {"REST": "rest", "MVC": "mvc", "PAUSA": "pause", "RECOVERY": "recovery"}.get(base, "task" if base.startswith("SERIE") else "other")


def planned_reps(template: dict | None, cfg: dict) -> int | None:
    """Repeticiones que pedía el protocolo (las realizadas): suma de max_reps de las etapas de tarea de la
    plantilla o, sin plantilla, series × repeticiones por serie del protocolo."""
    if template:
        n = [st.get("max_reps") for st in template.get("stages", []) if st.get("role") == "task"]
        return int(sum(n)) if n and all(n) else None
    ex = cfg.get("exercise") or {}
    return int(ex["series"] * ex["reps_per_series"]) if ex.get("series") and ex.get("reps_per_series") else None


def r(x, nd=4):
    try:
        x = float(x)
    except (TypeError, ValueError):
        return None
    return None if not np.isfinite(x) else round(x, nd)


def stage_label(s: str) -> str:
    base, _, k = s.partition("#")
    lab = STAGE_LABELS.get(base, base)
    return f"{lab} {k}" if k else lab


def box(values) -> dict:
    v = np.asarray([x for x in values if np.isfinite(x)], float)
    if not len(v):
        return {"n": 0}
    q1, med, q3 = np.percentile(v, [25, 50, 75])
    iqr = q3 - q1
    lo = v[v >= q1 - 1.5 * iqr].min()
    hi = v[v <= q3 + 1.5 * iqr].max()
    return {"n": int(len(v)), "mean": r(v.mean(), 2), "sd": r(v.std(ddof=1), 2) if len(v) > 1 else 0,
            "q1": r(q1, 2), "median": r(med, 2), "q3": r(q3, 2), "lo": r(lo, 2), "hi": r(hi, 2),
            "values": [r(x, 2) for x in v]}


def hypothesis_id(text: str) -> str:
    """Identificador estable de cada hipótesis, para que la página no dependa del orden."""
    t = text.lower()
    rules = [("pico", "vl_pico"), ("co-contracción", "bf_menor"), ("mdf del vl", "fatiga_vl"),
             ("mdf del bf", "fatiga_bf"), ("rms del vl regresa", "reposo_vl"), ("rms del bf regresa", "reposo_bf"),
             ("piel", "piel_vl")]
    return next((i for k, i in rules if k in t), re.sub(r"\W+", "_", t)[:30])


def notices(session: Path, ev: pd.DataFrame, scale_measured: bool) -> list[str]:
    out = []
    if ev["detail"].astype(str).str.contains("reconstruido").any():
        out.append("Marcas de etapas y termogramas reconstruidas después de la sesión a partir del EMG")
    if not scale_measured:
        out.append("Amplitudes en mV con escala nominal (sin calibración del ADC)")
    out.append("Resultados descriptivos de un participante")
    return out


def limitations(subject: str) -> list[dict]:
    """Limitaciones redactadas en el informe. Solo aplican al sujeto del que trata ese informe."""
    doc = REPO / "docs" / "Informe - Resultados y limitaciones.md"
    metodos = REPO / "docs" / "Informe - Métodos.md"
    if not doc.exists() or not metodos.exists() or f"(código {subject})" not in metodos.read_text():
        return []
    txt = doc.read_text().split("## Limitaciones", 1)[1]
    items = re.split(r"\n(?=\d+\. )", txt.strip())
    out = []
    for it in items:
        m = re.match(r"\d+\. \*\*(.+?)\*\*\s*(.*)", it.strip(), flags=re.S)
        if m:
            body = re.sub(r"\s*\n\s*-\s*", " · ", m.group(2).strip()).replace("\n", " ")
            out.append({"title": m.group(1).rstrip("."), "text": re.sub(r"\*\*|`", "", body)})
    return out


def export(session: Path) -> dict:
    P = session / layout.PROCESSED_DIR
    emg, th = P / "emg", P / "thermal"
    qc = json.loads((P / "qc" / "qc_report.json").read_text())
    meta = json.loads((emg / "pipeline.json").read_text())
    refs = json.loads((emg / "reference.json").read_text())
    man = json.loads((P / "reproducibilidad.json").read_text()) if (P / "reproducibilidad.json").exists() else {}
    sess_meta = json.loads((session / "session.json").read_text())
    proto_cfg = yaml.safe_load((REPO / "config" / "protocol_squat.yaml").read_text()) or {}
    caps_p = P / "thermal" / "tablas" / "capturas.csv"
    thermal_view = str(pd.read_csv(caps_p)["view"].mode().iloc[0]) if caps_p.exists() else None
    st = pd.read_csv(emg / "tablas" / "summary_stages.csv")
    reps = pd.read_csv(emg / "tablas" / "reps.csv")
    feat = pd.read_csv(emg / "tablas" / "features_phase.csv")
    ons = pd.read_csv(emg / "tablas" / "onsets.csv")
    corr = pd.read_csv(emg / "tablas" / "correlacion_canales.csv")
    curves = pd.read_csv(emg / "tablas" / "patron_activacion.csv")
    roi = pd.read_csv(th / "tablas" / "roi_stats.csv")
    dt = pd.read_csv(th / "tablas" / "delta_t.csv")
    caps = pd.read_csv(th / "tablas" / "capturas.csv")
    integ = pd.read_csv(P / "integrado" / "emg_vs_temperatura.csv")
    ev = pd.read_csv(session / "events.csv")
    t_emg0 = float(ev.loc[ev["event"] == "EMG_START", "t_pc_s"].iloc[0])
    E, T = _emg_findings(session), _thermal_findings(session)
    muscles = list(dict.fromkeys(st["muscle"]))
    phases = ["inicio", "pico", "recuperacion"]
    v = feat[feat["valid"]]

    stages = []
    for s, g in st.groupby("stage", sort=False):
        g = g.set_index("muscle")
        stages.append({"id": s, "label": stage_label(s), "role": stage_role(s, sess_meta.get("protocol_template")), "t0": r(g["t_start_s"].iloc[0], 2),
                       "t1": r(g["t_end_s"].iloc[0], 2),
                       "muscles": {m: {"rms_mv": r(g.loc[m, "rms_mean_mv"]), "rms_max_mv": r(g.loc[m, "rms_max_mv"]),
                                       "pct": r(g.loc[m, "rms_mean_pct"], 2), "mdf_hz": r(g.loc[m, "mdf_hz"], 1)}
                                   for m in g.index}})
    thermal_times = {}
    for _, e in ev[ev["event"].str.startswith("THERMAL_T")].iterrows():
        thermal_times[e["event"].replace("THERMAL_", "")] = r(e["t_pc_s"] - t_emg0, 2)

    phase_box = {m: {str(s): {p: box(v.loc[(v["muscle"] == m) & (v["phase"] == p)
                                           & ((v["series"] == s) if s != "todas" else True), "rms_mean_pct"])
                              for p in phases}
                     for s in [*sorted(v["series"].unique()), "todas"]}
                 for m in muscles}
    phase_mv = {m: {p: r(v.loc[(v["muscle"] == m) & (v["phase"] == p), "rms_mean_mv"].mean()) for p in phases}
                for m in muscles}
    pattern = {m: {s: [{"pct": r(x.pct, 1), "mean": r(x.mean_pct, 2), "sd": r(x.sd_pct, 2)}
                       for x in g.itertuples()]
                   for s, g in curves[curves["muscle"] == m].groupby("series", sort=False)}
               for m in muscles}
    pattern_n = {m: {s: int(g["n"].iloc[0]) for s, g in curves[curves["muscle"] == m].groupby("series")}
                 for m in muscles}

    mdf_rep = v.groupby(["muscle", "series", "rep"])["mdf_hz"].mean().reset_index()
    fatigue = {}
    for m in muscles:
        fatigue[m] = []
        for s, g in mdf_rep[mdf_rep["muscle"] == m].groupby("series"):
            x, y = g["rep"].to_numpy(float), g["mdf_hz"].to_numpy(float)
            slope, icpt = np.polyfit(x, y, 1) if len(x) >= 3 else (np.nan, np.nan)
            fatigue[m].append({"series": int(s), "mean": r(y.mean(), 1), "sd": r(y.std(ddof=1), 1),
                               "slope": r(slope, 3), "intercept": r(icpt, 2),
                               "points": [{"rep": int(a), "mdf": r(b, 1)} for a, b in zip(x, y)]})

    vo = ons[ons["valid"]]
    onset = {m: {k: int(n) for k, n in vo[vo["muscle"] == m]["onset_status"].value_counts().items()}
             for m in muscles}

    moments = sorted(roi["moment"].unique(), key=lambda x: (len(x), x))
    rois = list(dict.fromkeys(roi["roi"]))
    thermal = {
        "reference": T.get("ref", "T1"),
        "rois": rois,
        "moments": [{"id": mo, "when": MOMENT_WHEN.get(mo, ""), "t": thermal_times.get(mo),
                     "shift_px": [int(caps.loc[caps["moment"] == mo, "dx_px"].iloc[0]),
                                  int(caps.loc[caps["moment"] == mo, "dy_px"].iloc[0])],
                     "align_peak": r(caps.loc[caps["moment"] == mo, "align_peak"].iloc[0], 3),
                     "skin_mean_c": r(caps.loc[caps["moment"] == mo, "skin_mean_c"].iloc[0], 2),
                     "roi": {ro: {"mean": r(roi.loc[(roi["moment"] == mo) & (roi["roi"] == ro), "mean"].iloc[0], 2),
                                  "delta": r(dt.loc[(dt["moment"] == mo) & (dt["roi"] == ro), "delta_c"].iloc[0], 2)}
                             for ro in rois}}
                    for mo in moments],
        "repeatability_c": r((roi[roi["moment"] == "T2"].set_index("roi")["mean"]
                              - roi[roi["moment"] == "T1"].set_index("roi")["mean"]).abs().max(), 2),
        "integration": [{"moment": x.moment, "stage": x.emg_stage if isinstance(x.emg_stage, str) else None,
                         "delta": r(x.delta_c, 2), "rms_mv": r(x.rms_mean_mv), "pct": r(x.rms_mean_pct, 1),
                         "mdf_hz": r(x.mdf_hz, 1)} for x in integ.itertuples()],
    }

    hyp = [{"id": hypothesis_id(h[0]), "text": h[0], "result": h[1], "data": h[2]}
           for h in (E.get("hyp", []) + T.get("hyp", []))]
    pmeta = session_meta.read(session)
    subject = sess_meta.get("subject", session.name.split("_")[0])
    excl = reps.loc[~reps["valid"], "exclusion"].fillna("").str.split(";").explode().value_counts()
    xt = meta.get("crosstalk", {}).get("ch2_from_ch1", {})
    data = {
        "subject": subject,
        "date": str(sess_meta.get("created", ""))[:10],
        "protocol_version": meta.get("protocol_version"),
        "generated": man.get("generated"),
        "commit": (man.get("git", {}).get("commit") or "")[:7],
        "study": {
            "exercise": EXERCISES.get(cfg_ex := str((proto_cfg.get("exercise") or {}).get("type", "")), cfg_ex.replace("_", " ") or "ejercicio"),
            "muscle_names": {m: MUSCLE_NAMES.get(m, m) for m in muscles},
            "thermal_view": VIEWS.get(thermal_view, thermal_view.lower()) if thermal_view else None,
            "template": (sess_meta.get("protocol_template") or {}).get("name"),
        },
        "participant": pmeta["participant"],
        "conditions": pmeta["conditions"],
        "notice": notices(session, ev, bool(qc.get("scale_measured"))),
        "qc": {"verdict": qc.get("verdict"), "duration_s": r(qc.get("duration_s"), 1),
               "loss_pct": r(qc["checks"]["packet_loss_pct"]["value"], 2),
               "max_gap_ms": r(qc["checks"]["max_gap_ms"]["value"], 0), "fs_hz": sess_meta.get("fs_hz"),
               "n_ch": sess_meta.get("n_ch")},
        "reps": {"total": int(len(reps)), "valid": int(reps["valid"].sum()), "planned": planned_reps(sess_meta.get("protocol_template"), proto_cfg),
                 "by_series": [{"series": int(s), "total": int(len(g)), "valid": int(g["valid"].sum()),
                                "median_s": r(g["duration_s"].median(), 2)} for s, g in reps.groupby("series")],
                 "excluded": {k: int(n) for k, n in excl.items() if k},
                 "median_duration_s": r(reps["duration_s"].median(), 2)},
        "normalization": {m: {"method": x["method"], "ref_mv": r(x["value_mv"]),
                              "all_mv": {k: r(y) for k, y in x.get("all_mv", {}).items()}} for m, x in refs.items()},
        "crosstalk": {"mode": xt.get("mode"), "k_median": r(xt.get("k_median"), 3), "k_p95": r(xt.get("k_p95"), 3),
                      "var_removed_pct": r(xt.get("var_removed_pct"), 1),
                      "corr_after": [{"stage": stage_label(x.stage), "r": r(x.r, 3)} for x in corr.itertuples()]},
        "muscles": muscles,
        "stages": stages,
        "thermal_times": thermal_times,
        "phases": phases,
        "phase_box": phase_box,
        "phase_mv": phase_mv,
        "pattern": pattern,
        "pattern_n": pattern_n,
        "fatigue": fatigue,
        "onset": onset,
        "thermal": thermal,
        "hypotheses": hyp,
        "observations": (E.get("obs", []) + T.get("obs", [])),
        "limitations": limitations(subject),
        "params": {"band_hz": meta.get("band_hz"), "rms_window_ms": 500, "rms_overlap": 0.5, "envelope_hz": 3,
                   "onset": "media + 3 DE del reposo, ≥ 25 ms, envolvente a 10 Hz",
                   "segmentation": meta.get("segmentation"), "exclusion": "saturación, hueco > 20 ms, duración ±30 %",
                   "phases": "inicio 0–33 %, pico 33–67 %, recuperación 67–100 %"},
    }
    return data


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--session", nargs="+", default=[str(REPO / "data" / "S01_20261125_133815")])
    a = ap.parse_args(argv)
    OUT.mkdir(parents=True, exist_ok=True)
    idx_p = OUT / "index.json"
    index = json.loads(idx_p.read_text()) if idx_p.exists() else []
    for s in a.session:
        session = Path(s)
        data = export(session)
        name = f"{data['subject']}.json"
        (OUT / name).write_text(json.dumps(data, ensure_ascii=False, separators=(",", ":")))
        index = [x for x in index if x["subject"] != data["subject"]] + [
            {"subject": data["subject"], "date": data["date"], "file": name}]
        print(f"{OUT / name}: {(OUT / name).stat().st_size / 1024:.0f} KB")
    idx_p.write_text(json.dumps(sorted(index, key=lambda x: x["subject"]), ensure_ascii=False, indent=1))
    return 0


if __name__ == "__main__":
    sys.exit(main())
