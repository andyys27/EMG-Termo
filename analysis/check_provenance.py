#!/usr/bin/env python3
"""Anexo de procedencia: recalcula cada cifra citada en el informe y la compara con el valor del texto.

  python analysis/check_provenance.py --session data/S01_20261125_133815

Escribe docs/Informe - Anexo de procedencia.md con, para cada cifra: dónde aparece, el valor del
informe, el archivo de origen y cómo se obtiene, el valor recalculado y si coincide (dentro del
redondeo del texto). Termina con código 1 si alguna cifra no coincide.
"""
from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

import numpy as np
import pandas as pd

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "host"))

from emgthermo.core import layout  # noqa: E402


def build(session: Path) -> list[dict]:
    P = session / layout.PROCESSED_DIR
    emg, th = P / "emg", P / "thermal"
    qc = json.loads((P / "qc" / "qc_report.json").read_text())
    meta = json.loads((emg / "pipeline.json").read_text())
    refs = json.loads((emg / "reference.json").read_text())
    st = pd.read_csv(emg / "tablas" / "summary_stages.csv").set_index(["stage", "muscle"])
    reps = pd.read_csv(emg / "tablas" / "reps.csv")
    feat = pd.read_csv(emg / "tablas" / "features_phase.csv")
    ons = pd.read_csv(emg / "tablas" / "onsets.csv")
    corr = pd.read_csv(emg / "tablas" / "correlacion_canales.csv").set_index("stage")["r"]
    roi = pd.read_csv(th / "tablas" / "roi_stats.csv").set_index(["moment", "roi"])
    dt = pd.read_csv(th / "tablas" / "delta_t.csv").set_index(["moment", "roi"])
    caps = pd.read_csv(th / "tablas" / "capturas.csv")
    v = feat[feat["valid"]]
    ph = v.groupby(["muscle", "phase"])["rms_mean_pct"]
    ph_mv = v.groupby(["muscle", "phase"])["rms_mean_mv"].mean()
    mdf_s = v.groupby(["muscle", "series"])["mdf_hz"]
    mdf_ph = v.groupby(["muscle", "phase"])["mdf_hz"].mean()
    vo = ons[ons["valid"]]
    series = [s for s in st.index.get_level_values(0).unique() if s.startswith("SERIE")]
    rms_series = {m: st.loc[[(s, m) for s in series], "rms_mean_mv"].mean() for m in ("VL", "BF")}

    # Correlación antes de corregir la fuga: se recalcula desde los datos crudos (no está en processed/)
    from scipy.signal import butter, sosfiltfilt

    raw = pd.read_csv(session / "emg_raw.csv")
    sos = butter(4, [20, 300], "bandpass", fs=2000, output="sos")
    ev = pd.read_csv(session / "events.csv")
    t_emg0 = ev.loc[ev["event"] == "EMG_START", "t_pc_s"].iloc[0]

    def win(name, k=0):
        a = ev.loc[ev["event"] == f"{name}_START", "t_pc_s"].iloc[k] - t_emg0
        b = ev.loc[ev["event"] == f"{name}_END", "t_pc_s"].iloc[k] - t_emg0
        return int(a * 2000), int(b * 2000)

    def r_raw(a, b):
        x = sosfiltfilt(sos, raw["ch1"].values[a:b] - raw["ch1"].values[a:b].mean())
        y = sosfiltfilt(sos, raw["ch2"].values[a:b] - raw["ch2"].values[a:b].mean())
        return float(np.corrcoef(x, y)[0, 1])

    r_rest = r_raw(*win("REST"))
    r_ser = np.mean([r_raw(*win(f"SERIE_{k}")) for k in (1, 2, 3)])
    a1, b1 = win("SERIE_1")
    ch1_ser = raw["ch1"].values[a1:b1]

    xt = meta["crosstalk"]["ch2_from_ch1"]
    excl = reps.loc[~reps["valid"], "exclusion"].str.split(";").explode().value_counts()
    D = "Resultados"
    rows = [
        # (sección, descripción, valor en el informe, decimales, fuente, cómo, valor recalculado)
        (D, "Duración del registro EMG (s)", 295.5, 1, "qc/qc_report.json", "duration_s", qc["duration_s"]),
        (D, "Tramas perdidas (%)", 0.11, 2, "qc/qc_report.json", "checks.packet_loss_pct", qc["checks"]["packet_loss_pct"]["value"]),
        (D, "Hueco más largo (ms)", 130, 0, "qc/qc_report.json", "checks.max_gap_ms", qc["checks"]["max_gap_ms"]["value"]),
        (D, "Mínimo ch1 en la serie 1 (cuentas)", 8963, 0, "emg_raw.csv", "mín. de ch1 en SERIE_1", ch1_ser.min()),
        (D, "Máximo ch1 en la serie 1 (cuentas)", 23023, 0, "emg_raw.csv", "máx. de ch1 en SERIE_1", ch1_ser.max()),
        (D, "r entre canales en reposo, sin corregir", -0.14, 2, "emg_raw.csv", "corr. filtrada 20–300 Hz en REST", r_rest),
        (D, "r entre canales en las series, sin corregir", -0.00, 2, "emg_raw.csv", "media de las 3 series", r_ser),
        (D, "k mediana de la fuga", 0.00, 2, "emg/pipeline.json", "crosstalk.ch2_from_ch1.k_median", xt["k_median"]),
        (D, "k percentil 95", 0.29, 2, "emg/pipeline.json", "crosstalk.ch2_from_ch1.k_p95", xt["k_p95"]),
        (D, "Varianza de ch2 eliminada (%)", 0.9, 1, "emg/pipeline.json", "crosstalk.ch2_from_ch1.var_removed_pct", xt["var_removed_pct"]),
        (D, "r corregida mínima", -0.18, 2, "emg/tablas/correlacion_canales.csv", "mín. de r", corr.min()),
        (D, "r corregida máxima", -0.01, 2, "emg/tablas/correlacion_canales.csv", "máx. de r", corr.max()),
        (D, "Repeticiones detectadas", 59, 0, "emg/tablas/reps.csv", "filas", len(reps)),
        (D, "Repeticiones válidas", 48, 0, "emg/tablas/reps.csv", "valid = True", int(reps["valid"].sum())),
        (D, "Repeticiones en la serie 3", 20, 0, "emg/tablas/reps.csv", "series = 3", int((reps["series"] == 3).sum())),
        (D, "Excluidas por duración", 2, 0, "emg/tablas/reps.csv", "exclusion = duracion", int(excl.get("duracion", 0))),
        (D, "Excluidas por saturación", 7, 0, "emg/tablas/reps.csv", "exclusion = saturacion", int(excl.get("saturacion", 0))),
        (D, "Excluidas por hueco", 2, 0, "emg/tablas/reps.csv", "exclusion = hueco", int(excl.get("hueco", 0))),
        (D, "Duración mediana de la repetición (s)", 2.02, 2, "emg/tablas/reps.csv", "mediana de duration_s", reps["duration_s"].median()),
        (D, "Referencia VL (mV)", 0.913, 3, "emg/reference.json", "VL.value_mv", refs["VL"]["value_mv"]),
        (D, "Referencia BF (mV)", 0.607, 3, "emg/reference.json", "BF.value_mv", refs["BF"]["value_mv"]),
        (D, "RMS de la CVM, VL (mV, mejor ventana)", 0.556, 3, "emg/reference.json", "VL.all_mv.mvc", refs["VL"]["all_mv"]["mvc"]),
    ]
    for stage, label in [("REST", "reposo"), ("MVC", "CVM"), ("RECOVERY", "enfriamiento")]:
        for m in ("VL", "BF"):
            rows.append((D, f"RMS {label} {m} (mV)", None, 3, "emg/tablas/summary_stages.csv",
                         f"{stage}, {m}, rms_mean_mv", st.loc[(stage, m), "rms_mean_mv"]))
    rows += [
        (D, "RMS medio en las series, VL (mV)", 0.52, 2, "emg/tablas/summary_stages.csv", "media de SERIE_1–3", rms_series["VL"]),
        (D, "RMS medio en las series, BF (mV)", 0.31, 2, "emg/tablas/summary_stages.csv", "media de SERIE_1–3", rms_series["BF"]),
    ]
    for m in ("VL", "BF"):
        for p, val in zip(("inicio", "pico", "recuperacion"),
                          {"VL": (27.2, 84.1, 54.9), "BF": (25.8, 76.1, 53.1)}[m]):
            rows.append(("Tabla R2", f"RMS {m} {p} (% ref)", val, 1, "emg/tablas/features_phase.csv",
                         f"media de rms_mean_pct, {m}, {p}, valid", ph.mean()[(m, p)]))
    rows += [
        ("Tabla R2", "RMS VL pico (mV)", 0.767, 3, "emg/tablas/features_phase.csv", "media de rms_mean_mv", ph_mv[("VL", "pico")]),
        ("Tabla R2", "RMS BF pico (mV)", 0.462, 3, "emg/tablas/features_phase.csv", "media de rms_mean_mv", ph_mv[("BF", "pico")]),
        (D, "VL pico / inicio", 3.1, 1, "emg/tablas/features_phase.csv", "cociente de medias", ph.mean()[("VL", "pico")] / ph.mean()[("VL", "inicio")]),
        (D, "VL pico / recuperación", 1.5, 1, "emg/tablas/features_phase.csv", "cociente de medias", ph.mean()[("VL", "pico")] / ph.mean()[("VL", "recuperacion")]),
        (D, "VL pico / reposo", 12, 0, "features_phase + summary_stages", "pico (%) / REST (%)", ph.mean()[("VL", "pico")] / st.loc[("REST", "VL"), "rms_mean_pct"]),
    ]
    for m, vals in {"VL": (43.0, 41.1, 43.2), "BF": (46.3, 44.4, 43.1)}.items():
        for k, val in zip((1, 2, 3), vals):
            rows.append(("Tabla R3", f"MDF {m} serie {k} (Hz)", val, 1, "emg/tablas/features_phase.csv",
                         f"media de mdf_hz, {m}, serie {k}, valid", mdf_s.mean()[(m, k)]))
    rows += [
        ("Tabla R3", "MDF VL pico (Hz)", 35.6, 1, "emg/tablas/features_phase.csv", "media de mdf_hz, VL, pico", mdf_ph[("VL", "pico")]),
        ("Tabla R3", "MDF VL inicio (Hz)", 43.4, 1, "emg/tablas/features_phase.csv", "media de mdf_hz, VL, inicio", mdf_ph[("VL", "inicio")]),
        ("Tabla R3", "MDF VL recuperación (Hz)", 48.3, 1, "emg/tablas/features_phase.csv", "media de mdf_hz, VL, recuperacion", mdf_ph[("VL", "recuperacion")]),
        (D, "Latencias medibles (casos válidos)", 23, 0, "emg/tablas/onsets.csv", "onset_status = ok, valid", int((vo["onset_status"] == "ok").sum())),
        (D, "Casos válidos (rep. × músculo)", 96, 0, "emg/tablas/onsets.csv", "valid = True", len(vo)),
        (D, "Umbral de inicio VL (mV)", 0.168, 3, "emg/tablas/onsets.csv", "threshold_mv, VL", ons.loc[ons["muscle"] == "VL", "threshold_mv"].iloc[0]),
        (D, "Umbral de inicio BF (mV)", 0.023, 3, "emg/tablas/onsets.csv", "threshold_mv, BF", ons.loc[ons["muscle"] == "BF", "threshold_mv"].iloc[0]),
    ]
    for mom, (vl, dvl, ct, dct, rd, drd) in {
            "T1": (28.32, 0.00, 27.64, 0.00, 27.52, 0.00), "T3": (28.40, 0.08, 27.64, 0.00, 27.46, -0.06),
            "T4": (28.36, 0.04, 27.61, -0.03, 27.60, 0.08), "T5": (27.90, -0.42, 27.89, 0.25, 27.44, -0.08),
            "T6": (28.03, -0.29, 27.50, -0.13, 27.50, -0.02), "T7": (27.74, -0.58, 27.41, -0.23, 27.11, -0.41)}.items():
        for r, a, d in (("VL", vl, dvl), ("control", ct, dct), ("rodilla", rd, drd)):
            rows.append(("Tabla R4", f"{mom} {r} media (°C)", a, 2, "thermal/tablas/roi_stats.csv", f"{mom}, {r}, mean", roi.loc[(mom, r), "mean"]))
            rows.append(("Tabla R4", f"{mom} {r} ΔT (°C)", d, 2, "thermal/tablas/delta_t.csv", f"{mom}, {r}, delta_c", dt.loc[(mom, r), "delta_c"]))
    t12 = (roi.xs("T2")["mean"] - roi.xs("T1")["mean"]).abs().max()
    rows += [
        (D, "Diferencia máxima T1–T2 entre ROI (°C)", 0.07, 2, "thermal/tablas/roi_stats.csv", "máx. |T2 − T1| de las medias", t12),
        (D, "Corrimiento horizontal máximo (px)", 18, 0, "thermal/tablas/capturas.csv", "máx. dx_px", caps["dx_px"].max()),
        (D, "Corrimiento vertical máximo (px)", 16, 0, "thermal/tablas/capturas.csv", "máx. dy_px", caps["dy_px"].max()),
    ]
    out = []
    for sec, desc, val, nd, src, how, got in rows:
        got = float(got)
        ok = None if val is None else abs(round(got, nd) - val) <= 0.5 * 10 ** (-nd) + 1e-9
        out.append(dict(sección=sec, cifra=desc, informe="—" if val is None else f"{val:.{nd}f}",
                        recalculado=f"{got:.{nd}f}", fuente=src, cálculo=how,
                        estado="" if ok is None else ("✓" if ok else "✗ revisar")))
    return out


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--session", default=str(REPO / "data" / "S01_20261125_133815"))
    ap.add_argument("--out", default=str(REPO / "docs" / "Informe - Anexo de procedencia.md"))
    a = ap.parse_args(argv)
    session = Path(a.session)
    rows = build(session)
    df = pd.DataFrame(rows)
    man = json.loads((session / layout.PROCESSED_DIR / "reproducibilidad.json").read_text())
    bad = df[df["estado"].str.startswith("✗")]
    L = ["# Anexo de procedencia de las cifras", "",
         f"Cada cifra citada en el informe se recalculó desde los resultados de `processed/` de la sesión "
         f"{session.name} (o desde los datos crudos cuando se indica `emg_raw.csv`). Las rutas son relativas a "
         f"`data/{session.name}/processed/`.", "",
         f"- Resultados generados el {man['generated']} con el commit `{man['git']['commit'][:7]}` "
         f"(cambios sin commit: {'sí' if man['git']['uncommitted_changes'] else 'no'}), protocolo "
         f"`{man['protocol_version']}`.",
         "- Para regenerarlos: `python analysis/make_report.py --clean`; para verificar este anexo: "
         "`python analysis/check_provenance.py`.",
         f"- Cifras verificadas: {int((df['estado'] == '✓').sum())}; con diferencias: {len(bad)}.", ""]
    for sec, g in df.groupby("sección", sort=False):
        L += [f"## {sec}", "", "| Cifra | Informe | Recalculado | Estado | Fuente | Cálculo |",
              "| --- | --- | --- | --- | --- | --- |"]
        L += [f"| {r.cifra} | {r.informe} | {r.recalculado} | {r.estado} | `{r.fuente}` | {r.cálculo} |"
              for r in g.itertuples()]
        L.append("")
    Path(a.out).write_text("\n".join(L))
    print(f"{len(df)} cifras; {int((df['estado'] == '✓').sum())} coinciden; {len(bad)} con diferencias")
    for r in bad.itertuples():
        print(f"  ✗ {r.cifra}: informe {r.informe}, recalculado {r.recalculado}")
    print(f"Anexo: {a.out}")
    return 1 if len(bad) else 0


if __name__ == "__main__":
    sys.exit(main())
