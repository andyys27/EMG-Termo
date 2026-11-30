#!/usr/bin/env python3
"""Termografía de una sesión: índice de capturas, vistas previas, estadísticos por ROI y ΔT.

  python analysis/run_thermal_analysis.py --session data/S01_<fecha>

Pasos:
  1. Copiar la exportación de AnalyzIR (CSV de matriz, IR_*.jpg, reporte .txt) a <sesión>/thermal/raw/.
     Si hay varias capturas, nombrar cada CSV igual que su JPG (IR_..._0472.csv) para emparejarlos.
  2. Correr este script: crea/actualiza thermal/index.csv y genera una vista previa por captura
     (processed/thermal/previews/preview_<archivo>.png) con la cuadrícula en píxeles para ubicar las ROI.
  3. Llenar en index.csv las columnas moment (BASELINE, T1 … T7), view (ANT)
     y los parámetros del recuadro de la imagen; definir las ROI en config/thermal_rois.json.
  4. Volver a correrlo: escribe processed/thermal/tablas/ (roi_stats.csv, delta_t.csv),
     processed/thermal/figuras/ (montaje con ROI y ΔT) y, si ya se corrió el pipeline EMG,
     processed/integrado/ (ΔT del VL frente a la activación EMG de la etapa previa).
"""
import argparse
import sys
from pathlib import Path

import numpy as np
import pandas as pd

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "host"))

from emgthermo.core import layout  # noqa: E402
from emgthermo.processing.thermal.index import build_index, fill_times  # noqa: E402
from emgthermo.processing.thermal.loader import ThermalFormatError, read_jpg, read_matrix_csv  # noqa: E402
from emgthermo.processing.report import write_overview, write_readme, write_thermal_summary  # noqa: E402
from emgthermo.processing.thermal.align import MIN_SCORE, estimate_shift  # noqa: E402
from emgthermo.processing.thermal.roi import load_rois, roi_stats, view_masks  # noqa: E402


def preview(out: Path, temp: np.ndarray, jpg: Path | None, cfg: dict, view: str | None, title: str,
            shift: tuple[int, int] = (0, 0)) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    vis = read_jpg(jpg)[1] if jpg and jpg.exists() else None
    fig, axes = plt.subplots(1, 2 if vis is not None else 1, figsize=(13 if vis is not None else 7, 5), squeeze=False)
    ax = axes[0, 0]
    im = ax.imshow(temp, cmap="inferno", origin="upper")
    fig.colorbar(im, ax=ax, label="°C", fraction=0.035)
    h, w = temp.shape
    ax.set_xticks(np.arange(0, w + 1, 32))
    ax.set_yticks(np.arange(0, h + 1, 32))
    ax.grid(color="white", alpha=0.25, lw=0.5)
    ax.set_xlabel("x (px)")
    ax.set_ylabel("y (px)")
    ax.set_title(title, fontsize=9)
    if view:
        try:
            masks, _ = view_masks(cfg, view, temp.shape, shift)
        except KeyError:
            masks = {}
        for name, m in masks.items():
            ax.contour(m, levels=[0.5], colors="cyan", linewidths=1)
            yy, xx = np.nonzero(m)
            ax.text(xx.mean(), yy.mean(), name, color="cyan", ha="center", fontsize=8)
    if vis is not None:
        axes[0, 1].imshow(vis)
        axes[0, 1].set_title("foto visible (solo referencia; no está alineada píxel a píxel)", fontsize=9)
        axes[0, 1].axis("off")
    fig.tight_layout()
    fig.savefig(out, dpi=110)
    plt.close(fig)


def hot_cold_zones(temp: np.ndarray) -> dict:
    """Zonas de mayor y menor temperatura de la piel (protocolo, análisis 7).

    Piel = píxeles por encima del umbral entre fondo y cuerpo (punto medio entre los percentiles 10 y 90).
    Se reporta el centroide del 2 % más caliente y del 2 % más frío de la piel, en píxeles y por cuadrante.
    """
    thr = (np.percentile(temp, 10) + np.percentile(temp, 90)) / 2
    skin = temp > thr
    v = temp[skin]
    h, w = temp.shape
    out = {"skin_thr_c": thr, "skin_mean_c": v.mean(), "skin_max_c": v.max(), "skin_min_c": v.min()}
    for name, sel in (("hot", temp >= np.percentile(v, 98)), ("cold", temp <= np.percentile(v, 2))):
        yy, xx = np.nonzero(sel & skin)
        cx, cy = float(xx.mean()), float(yy.mean())
        side = "izquierda" if cx < w / 2 else "derecha"
        level = "superior" if cy < h / 3 else ("media" if cy < 2 * h / 3 else "inferior")
        out.update({f"{name}_x": cx, f"{name}_y": cy, f"{name}_zone": f"{level}-{side}",
                    f"{name}_mean_c": float(temp[sel & skin].mean())})
    return out


def _moment_key(m: str) -> tuple:
    return (0, int(m[1:])) if m[:1] == "T" and m[1:].isdigit() else (1, m)


def roi_montage(path: Path, captures: list, cfg: dict) -> None:
    """Todas las capturas con las ROI ya desplazadas por la alineación, en una sola figura."""
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    if not captures:
        return
    captures = sorted(captures, key=lambda c: _moment_key(c[0]))
    vmin = np.percentile([np.percentile(c[2], 60) for c in captures], 50) - 3
    vmax = max(np.percentile(c[2], 99.5) for c in captures)
    n = len(captures)
    cols = min(4, n)
    rows_ = int(np.ceil(n / cols))
    fig, axes = plt.subplots(rows_, cols, figsize=(4.2 * cols, 3.4 * rows_), squeeze=False)
    for ax in axes.ravel():
        ax.axis("off")
    for ax, (moment, view, temp, shift) in zip(axes.ravel(), captures):
        im = ax.imshow(temp, cmap="inferno", vmin=vmin, vmax=vmax)
        masks, _ = view_masks(cfg, view, temp.shape, shift)
        for k, (name, m) in enumerate(masks.items()):
            ax.contour(m, levels=[0.5], colors=[f"C{k}"], linewidths=1.2)
            yy, xx = np.nonzero(m)
            if len(xx):
                ax.text(xx.min(), yy.min() - 3, name, color=f"C{k}", fontsize=7)
        ax.set_title(f"{moment} ({view})  corrimiento {shift[0]:+d}, {shift[1]:+d} px", fontsize=8)
    fig.colorbar(im, ax=axes.ravel().tolist(), label="°C", fraction=0.02)
    fig.savefig(path, dpi=130, bbox_inches="tight")
    plt.close(fig)


def delta_figure(path: Path, delta: pd.DataFrame, reference: str) -> None:
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    if delta.empty:
        return
    moments = sorted(delta["moment"].unique(), key=_moment_key)
    fig, ax = plt.subplots(figsize=(8, 4))
    for k, (roi, g) in enumerate(delta.groupby("roi", sort=False)):
        g = g.set_index("moment").reindex(moments)
        ax.plot(range(len(moments)), g["delta_c"], "o-", color=f"C{k}", label=roi)
    ax.axhline(0, color="k", lw=0.8)
    ax.set_xticks(range(len(moments)), moments)
    ax.set(ylabel=f"ΔT respecto a {reference} (°C)", title="Cambio de temperatura por ROI")
    ax.legend(fontsize=8)
    ax.grid(alpha=0.3)
    fig.tight_layout()
    fig.savefig(path, dpi=150)
    plt.close(fig)


# Momento termográfico → etapa EMG que acaba de terminar (protocolo v2.0). Los momentos "antes"
# (T1, T3, T5) se relacionan con la etapa anterior inmediata si existe.
MOMENT_STAGE = {"T2": "REST", "T3": "REST", "T4": "MVC", "T5": "PAUSA", "T6": "SERIE_3", "T7": "RECOVERY"}


def integrate_emg(session: Path, delta: pd.DataFrame, roi: str = "VL", muscle: str = "VL") -> None:
    """Paso 8 del protocolo: ΔT del VL en cada momento junto a la activación EMG de la etapa previa."""
    summary = layout.processed_emg_dir(session) / "tablas" / "summary_stages.csv"
    if not summary.exists() or delta.empty:
        print("Integración EMG–temperatura omitida: falta correr el pipeline EMG")
        return
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    st = pd.read_csv(summary)
    st = st[st["muscle"] == muscle].set_index("stage")
    series = st[st.index.str.startswith("SERIE")]
    d = delta[delta["roi"] == roi]
    rows = []
    for _, r in d.iterrows():
        stage = MOMENT_STAGE.get(r["moment"])
        if stage == "SERIE_3" and len(series):  # Después de las series: promedio de las tres
            emg = series[["rms_mean_mv", "rms_mean_pct", "mdf_hz"]].mean()
            label = "SERIE_1–3"
        elif stage in st.index:
            emg = st.loc[stage, ["rms_mean_mv", "rms_mean_pct", "mdf_hz"]]
            label = stage
        else:
            emg, label = pd.Series({"rms_mean_mv": np.nan, "rms_mean_pct": np.nan, "mdf_hz": np.nan}), None
        rows.append({"moment": r["moment"], "roi": roi, "delta_c": r["delta_c"], "mean_c": r["mean_c"],
                     "emg_stage": label, "muscle": muscle, **emg.to_dict()})
    tab = pd.DataFrame(rows).sort_values("moment", key=lambda s: s.map(_moment_key))
    out = layout.processed_integrated_dir(session)
    out.mkdir(parents=True, exist_ok=True)
    tab.to_csv(out / "emg_vs_temperatura.csv", index=False, float_format="%.3f")
    v = tab.dropna(subset=["rms_mean_pct"])
    fig, axes = plt.subplots(1, 2, figsize=(11, 4))
    for ax, col, xl in zip(axes, ["rms_mean_pct", "mdf_hz"], ["RMS medio de la etapa (% referencia)", "MDF (Hz)"]):
        ax.scatter(v[col], v["delta_c"], color="C0")
        for _, r in v.iterrows():
            ax.annotate(f"{r['moment']} ({r['emg_stage']})", (r[col], r["delta_c"]), fontsize=7,
                        xytext=(4, 3), textcoords="offset points")
        ax.axhline(0, color="k", lw=0.7)
        ax.set(xlabel=xl, ylabel=f"ΔT {roi} (°C)")
        ax.grid(alpha=0.3)
    fig.suptitle(f"Temperatura sobre el {roi} vs activación EMG del {muscle}", fontsize=10)
    fig.tight_layout()
    fig.savefig(out / "emg_vs_temperatura.png", dpi=150)
    plt.close(fig)


def delta_table(stats: pd.DataFrame, reference: str) -> pd.DataFrame:
    """ΔT de la media de cada ROI respecto al momento de referencia, por vista."""
    rows = []
    for (view, roi), g in stats[stats["moment"] != "BASELINE"].groupby(["view", "roi"]):
        ref = g.loc[g["moment"] == reference, "mean"]
        base = stats.loc[(stats["moment"] == "BASELINE") & (stats["view"] == view) & (stats["roi"] == roi), "mean"]
        rep_sd = float(base.std(ddof=1)) if len(base) > 1 else np.nan
        for _, r in g.iterrows():
            d = r["mean"] - ref.iloc[0] if not ref.empty else np.nan
            rows.append({"view": view, "roi": roi, "moment": r["moment"], "mean_c": r["mean"],
                         "delta_c": d, "repeat_sd_c": rep_sd,
                         # Cambio interpretable si supera 2× la variación entre capturas repetidas
                         "exceeds_repeatability": bool(abs(d) > 2 * rep_sd) if np.isfinite(d) and np.isfinite(rep_sd)
                         else pd.NA})
    return pd.DataFrame(rows)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--session", required=True, help="carpeta data/<sujeto>_<fecha>")
    ap.add_argument("--rois", default=str(REPO / "config" / "thermal_rois.json"))
    ap.add_argument("--reference", help="momento de referencia del ΔT (por defecto delta_reference de --rois)")
    ap.add_argument("--no-align", action="store_true", help="no alinear las capturas (ROI fijas en píxeles)")
    ap.add_argument("--align-method", choices=["edges", "phase"], default="edges",
                    help="alineación: bordes (por defecto) o correlación de fase (método original)")
    a = ap.parse_args(argv)

    session = Path(a.session)
    if not layout.thermal_raw_dir(session).is_dir():
        print(f"Error: falta {layout.thermal_raw_dir(session)} (copia ahí la exportación de AnalyzIR)")
        return 1
    cfg = load_rois(a.rois)
    idx = build_index(session, cfg.get("emissivity"))
    if idx.empty:
        print(f"No hay CSV en {layout.thermal_raw_dir(session)}")
        return 1
    ev_path = session / "events.csv"
    if ev_path.exists():
        idx = fill_times(idx, pd.read_csv(ev_path))
    out = layout.processed_thermal_dir(session)
    tab_dir, fig_dir = layout.out_dirs(out)
    prev_dir = out / "previews"
    prev_dir.mkdir(exist_ok=True)
    for old in list(out.glob("*.png")) + list(out.glob("*.csv")):  # Estructura anterior (todo suelto)
        old.unlink()
    captures = []  # (momento, vista, matriz, (dx, dy)) para el montaje
    cap_rows = []  # Una fila por captura: alineación y zonas extremas de la piel

    tdir = layout.thermal_dir(session)
    rows, pending_all, problems = [], set(), []
    # Imagen de referencia por vista para la alineación: la del momento de referencia del ΔT
    # (o la primera captura de esa vista). Las ROI de thermal_rois.json se definen sobre ella.
    reference = a.reference or cfg.get("delta_reference", "T1")
    align_ref: dict[str, np.ndarray] = {}
    if not a.no_align:
        for view, g in idx[idx["view"].notna()].groupby("view"):
            pick = g[g["moment"] == reference]
            row = (pick if len(pick) else g).iloc[0]
            try:
                align_ref[view] = read_matrix_csv(tdir / row["file"])
                print(f"Alineación {view}: referencia {row['file']}")
            except (ThermalFormatError, FileNotFoundError):
                pass
    for _, r in idx.iterrows():
        csv = tdir / r["file"]
        try:
            temp = read_matrix_csv(csv)
        except (ThermalFormatError, FileNotFoundError) as e:
            problems.append(str(e))
            continue
        view = r["view"] if isinstance(r["view"], str) else None
        moment = r["moment"] if isinstance(r["moment"], str) else None
        jpg = tdir / r["jpg"] if isinstance(r["jpg"], str) else None
        dx = dy = 0
        peak = np.nan
        if view in align_ref:
            dx, dy, peak = estimate_shift(align_ref[view], temp, method=a.align_method)
            if peak < MIN_SCORE[a.align_method]:
                problems.append(f"{r['file']}: alineación poco confiable ({a.align_method}, calidad {peak:.3f})")
        title = (f"{csv.name}  {temp.shape[1]}×{temp.shape[0]} px  "
                 f"min {temp.min():.1f}  máx {temp.max():.1f} °C  [{moment or 'sin momento'} / {view or 'sin vista'}]"
                 f"  desplazamiento ({dx:+d}, {dy:+d}) px")
        preview(prev_dir / f"preview_{csv.stem}.png", temp, jpg, cfg, view, title, (dx, dy))
        print(f"{r['file']}: {temp.shape[1]}×{temp.shape[0]} px, {temp.min():.1f}–{temp.max():.1f} °C"
              f"  momento={moment or '—'} vista={view or '—'}  dx={dx:+d} dy={dy:+d}")
        if not (view and moment):
            continue
        try:
            masks, pending = view_masks(cfg, view, temp.shape, (dx, dy))
        except KeyError as e:
            problems.append(str(e))
            continue
        pending_all.update(f"{view}:{p}" for p in pending)
        captures.append((moment, view, temp, (dx, dy)))
        cap_rows.append({"file": r["file"], "moment": moment, "view": view, "t_pc_s": r["t_pc_s"],
                         "dx_px": dx, "dy_px": dy, "align_peak": peak, "note": r.get("note"),
                         **hot_cold_zones(temp)})
        for name, m in masks.items():
            rows.append({"file": r["file"], "moment": moment, "view": view, "roi": name,
                         "t_pc_s": r["t_pc_s"], "dx_px": dx, "dy_px": dy, "align_peak": peak,
                         **roi_stats(temp, m)})

    idx.to_csv(layout.thermal_dir(session) / layout.THERMAL_INDEX, index=False)
    if rows:
        stats = pd.DataFrame(rows)
        stats.to_csv(tab_dir / "roi_stats.csv", index=False, float_format="%.3f")
        delta = delta_table(stats, reference)
        delta.to_csv(tab_dir / "delta_t.csv", index=False, float_format="%.3f")
        pd.DataFrame(cap_rows).to_csv(tab_dir / "capturas.csv", index=False, float_format="%.3f")
        roi_montage(fig_dir / "01_montaje_roi.png", captures, cfg)
        delta_figure(fig_dir / "02_delta_t.png", delta, reference)
        integrate_emg(session, delta)
        print(f"\nroi_stats.csv: {len(stats)} filas; delta_t.csv: {len(delta)} filas")
    else:
        print("\nSin estadísticos: falta llenar moment/view en thermal/index.csv o definir ROI.")
    if pending_all:
        print("ROI sin coordenadas en thermal_rois.json: " + ", ".join(sorted(pending_all)))
    for p in problems:
        print(f"⚠ {p}")
    if rows:
        write_thermal_summary(session)
        write_overview(session)
    write_readme(session)
    print(f"Resultados en {out}  (índice: {session / 'processed' / 'README.md'})")
    return 0


if __name__ == "__main__":
    sys.exit(main())
