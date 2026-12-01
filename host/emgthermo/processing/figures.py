"""Figuras del pipeline EMG, numeradas en el orden del informe (processed/emg/figuras/NN_*.png).

01 registro completo (cruda, filtrada, rectificada + envolvente, RMS) por músculo
02 acercamiento a una serie con repeticiones y fases
03 RMS medio ± DE por etapa (mV y % de la referencia)
04 diagrama de caja por fase (todas las series)
05 diagrama de caja por fase y serie
06 patrón de activación promedio por repetición (0–100 %) y co-contracción VL/BF
07 densidad espectral de potencia por etapa
08 frecuencia mediana por repetición (fatiga) con regresión por serie
09 latencia de inicio por serie
"""
from __future__ import annotations

from pathlib import Path

import matplotlib

matplotlib.use("Agg")
import matplotlib.pyplot as plt  # noqa: E402
import numpy as np  # noqa: E402
from scipy.signal import welch  # noqa: E402
from scipy.stats import linregress  # noqa: E402

STAGE_COLORS = {"REST": "#9ecae1", "MVC": "#fdae6b", "PAUSA": "#d9d9d9", "RECOVERY": "#a1d99b"}
SERIES_COLOR = "#fee391"
MUSCLE_COLORS = {"VL": "#1f77b4", "BF": "#d62728"}
PHASE_COLORS = {"inicio": "#c6dbef", "pico": "#fdd0a2", "recuperacion": "#c7e9c0"}
DPI = 150


def _mcolor(m: str, i: int = 0) -> str:
    return MUSCLE_COLORS.get(m, f"C{i}")


def _stage_color(name: str) -> str:
    return STAGE_COLORS.get(name.split("#")[0], SERIES_COLOR if name.startswith("SERIE") else "#eeeeee")


def _shade(ax, stages, labels=False):
    for name, (a, b) in stages.items():
        ax.axvspan(a, b, color=_stage_color(name), alpha=0.35, lw=0)
        if labels:
            ax.text((a + b) / 2, 1.02, name, transform=ax.get_xaxis_transform(), ha="center", fontsize=7)


def _save(fig, path):
    fig.tight_layout(rect=(0, 0, 1, 0.94))
    fig.savefig(path, dpi=DPI)
    plt.close(fig)


def _stage_order(stages):
    return [k for k, _ in sorted(stages.items(), key=lambda kv: kv[1][0])]


# --- 01 ---------------------------------------------------------------------------------------
def pipeline_overview(path, sess, chans, stages, reps_df):
    step = max(1, int(sess.fs // 250))
    fig, axes = plt.subplots(4, len(chans), sharex=True, figsize=(8 * len(chans), 9), squeeze=False)
    for j, c in enumerate(chans):
        col = _mcolor(c.muscle, j)
        ax = axes[:, j]
        ax[0].plot(sess.t[::step], c.mv[::step] - np.median(c.mv), lw=0.3, color="0.4")
        ax[0].set_title(f"{c.muscle}: señal cruda (sin offset)", pad=20)
        ax[0].set(ylabel="mV")
        ax[1].plot(sess.t[::step], c.y[::step], lw=0.3, color=col)
        ax[1].set(title=f"Filtrada {c.band[0]:g}–{c.band[1]:g} Hz", ylabel="mV")
        ax[2].plot(sess.t[::step], np.abs(c.y[::step]), lw=0.3, color="0.7", label="rectificada")
        ax[2].plot(sess.t[::step], c.env[::step], lw=1.0, color=col, label="envolvente")
        ax[2].set(title="Rectificación y envolvente", ylabel="mV")
        ax[2].legend(loc="upper right", fontsize=7)
        ax[3].plot(c.t_rms, c.rms, lw=1.0, color=col)
        ax[3].set(title="RMS (ventana 500 ms)", ylabel="mV", xlabel="tiempo de sesión (s)")
        for i, a in enumerate(ax):
            _shade(a, stages, labels=(i == 0))
            a.grid(alpha=0.25)
        for _, r in reps_df.iterrows():
            ax[3].axvline(r["t_start"], color="k" if r["valid"] else "r", lw=0.3, ls=":")
    _save(fig, path)


# --- 02 ---------------------------------------------------------------------------------------
def series_zoom(path, sess, chans, stages, reps_df, phase_bounds, series=1, span_s=12.0):
    s_reps = reps_df[reps_df["series"] == series]
    if s_reps.empty:
        return
    a = float(s_reps["t_start"].iloc[0]) - 1.0
    b = a + span_s
    m = (sess.t >= a) & (sess.t <= b)
    fig, axes = plt.subplots(len(chans), 1, sharex=True, figsize=(12, 2.8 * len(chans)), squeeze=False)
    for ax, (j, c) in zip(axes[:, 0], enumerate(chans)):
        col = _mcolor(c.muscle, j)
        ax.plot(sess.t[m], c.y[m], lw=0.3, color="0.7")
        ax.plot(sess.t[m], c.env[m], lw=1.4, color=col, label="envolvente")
        for _, r in s_reps.iterrows():
            if r["t_end"] < a or r["t_start"] > b:
                continue
            d = r["t_end"] - r["t_start"]
            for name, f0, f1 in phase_bounds:
                ax.axvspan(r["t_start"] + f0 * d, r["t_start"] + f1 * d, color=PHASE_COLORS.get(name, "#eee"),
                           alpha=0.5, lw=0)
            ax.axvline(r["t_start"], color="k" if r["valid"] else "r", lw=0.6)
            ax.text(r["t_start"], 1.01, str(int(r["rep"])), transform=ax.get_xaxis_transform(), fontsize=7)
        ax.set_ylabel(f"{c.muscle} (mV)")
        ax.grid(alpha=0.25)
    handles = [plt.Rectangle((0, 0), 1, 1, color=PHASE_COLORS.get(n, "#eee")) for n, _, _ in phase_bounds]
    axes[0, 0].legend(handles, [n for n, _, _ in phase_bounds], loc="upper right", fontsize=7, ncol=3)
    axes[0, 0].set_title(f"Serie {series}: repeticiones (número arriba; rojo = excluida) y fases", fontsize=10)
    axes[-1, 0].set_xlabel("tiempo de sesión (s)")
    _save(fig, path)


# --- 03 ---------------------------------------------------------------------------------------
def rms_by_stage(path, stages_df, chans, stages):
    order = _stage_order(stages)
    muscles = [c.muscle for c in chans]
    fig, axes = plt.subplots(1, 2, figsize=(14, 4.5))
    x = np.arange(len(order))
    w = 0.8 / max(1, len(muscles))
    for i, (m, c) in enumerate(zip(muscles, chans)):
        g = stages_df[stages_df["muscle"] == m].set_index("stage").reindex(order)
        sd = [np.nanstd(c.rms[(c.t_rms >= stages[s][0]) & (c.t_rms < stages[s][1])]) for s in order]
        ref = g["rms_mean_mv"] / g["rms_mean_pct"] * 100
        axes[0].bar(x + i * w, g["rms_mean_mv"], w, yerr=sd, capsize=3, color=_mcolor(m, i), label=m)
        axes[1].bar(x + i * w, g["rms_mean_pct"], w, yerr=np.array(sd) / ref.to_numpy() * 100, capsize=3,
                    color=_mcolor(m, i), label=m)
    for ax, yl in zip(axes, ["RMS medio (mV)", "RMS medio (% referencia)"]):
        ax.set_xticks(x + w * (len(muscles) - 1) / 2, order, rotation=30, fontsize=8)
        ax.set_ylabel(yl)
        ax.legend(fontsize=8)
        ax.grid(alpha=0.25, axis="y")
    axes[0].set_title("RMS por etapa (media ± DE de las ventanas)")
    axes[1].set_title("RMS normalizado por etapa")
    _save(fig, path)


# --- 04 / 05 ----------------------------------------------------------------------------------
def boxplot_phases(path, feat, stages_df, phase_names):
    muscles = list(dict.fromkeys(feat["muscle"]))
    fig, axes = plt.subplots(1, max(1, len(muscles)), figsize=(5 * max(1, len(muscles)), 4), squeeze=False)
    for i, (ax, m) in enumerate(zip(axes[0], muscles)):
        v = feat[(feat["muscle"] == m) & feat["valid"]]
        data = [v.loc[v["phase"] == p, "rms_mean_pct"].dropna().to_numpy() for p in phase_names]
        if any(len(d) for d in data):
            bp = ax.boxplot(data, tick_labels=phase_names, showmeans=True, patch_artist=True)
            for box, p in zip(bp["boxes"], phase_names):
                box.set(facecolor=PHASE_COLORS.get(p, "#eee"))
            for k, d in enumerate(data, start=1):
                ax.plot(np.full(len(d), k) + np.random.default_rng(0).uniform(-0.08, 0.08, len(d)), d,
                        "o", ms=3, alpha=0.6, color=_mcolor(m, i))
        rest = stages_df[(stages_df["muscle"] == m) & (stages_df["stage"] == "REST")]["rms_mean_pct"]
        if len(rest) and np.isfinite(rest.iloc[0]):
            ax.axhline(rest.iloc[0], color="k", ls="--", lw=1, label="reposo")
            ax.legend(fontsize=8)
        ax.set_title(f"{m}: RMS por fase (repeticiones válidas)")
        ax.set_ylabel("RMS medio (% referencia)")
        ax.grid(alpha=0.3, axis="y")
    _save(fig, path)


def boxplot_phase_series(path, feat, phase_names):
    muscles = list(dict.fromkeys(feat["muscle"]))
    series = sorted(feat["series"].unique())
    fig, axes = plt.subplots(1, max(1, len(muscles)), figsize=(6 * max(1, len(muscles)), 4.2), squeeze=False)
    w = 0.8 / max(1, len(series))
    for ax, m in zip(axes[0], muscles):
        v = feat[(feat["muscle"] == m) & feat["valid"]]
        for k, s in enumerate(series):
            data = [v.loc[(v["phase"] == p) & (v["series"] == s), "rms_mean_pct"].dropna().to_numpy()
                    for p in phase_names]
            pos = np.arange(len(phase_names)) + (k - (len(series) - 1) / 2) * w
            bp = ax.boxplot(data, positions=pos, widths=w * 0.9, patch_artist=True, showfliers=False)
            for box in bp["boxes"]:
                box.set(facecolor=plt.cm.Oranges(0.35 + 0.25 * k))
            ax.plot([], [], "s", color=plt.cm.Oranges(0.35 + 0.25 * k), label=f"serie {s}")
        ax.set_xticks(np.arange(len(phase_names)), phase_names)
        ax.set_title(f"{m}: RMS por fase y serie")
        ax.set_ylabel("RMS medio (% referencia)")
        ax.legend(fontsize=8)
        ax.grid(alpha=0.3, axis="y")
    _save(fig, path)


# --- 06 ---------------------------------------------------------------------------------------
def activation_curves(sess, chans, reps_df, refs, n_pts=101):
    """Envolvente media ± DE por repetición normalizada a 0–100 %, por músculo y serie ("todas" = total).

    Devuelve un DataFrame largo: muscle, series, pct, mean_pct, sd_pct, n (en % de la referencia).
    """
    import pandas as pd

    valid = reps_df[reps_df["valid"]]
    grid = np.linspace(0, 1, n_pts)
    rows = []
    for j, c in enumerate(chans):
        ref = refs.get(c.muscle, {}).get("value_mv") or 1.0
        curves = {}
        for _, r in valid.iterrows():
            m = (sess.t >= r["t_start"]) & (sess.t < r["t_end"])
            if m.sum() < 10:
                continue
            tt = (sess.t[m] - r["t_start"]) / (r["t_end"] - r["t_start"])
            curves.setdefault(int(r["series"]), []).append(np.interp(grid, tt, c.env[m]) / ref * 100)
        groups = {str(s): np.array(v) for s, v in curves.items()}
        if curves:
            groups["todas"] = np.vstack(list(curves.values()))
        for s, cv in groups.items():
            mu, sd = cv.mean(0), cv.std(0)
            rows += [dict(muscle=c.muscle, series=s, pct=float(100 * g), mean_pct=float(a), sd_pct=float(b), n=len(cv))
                     for g, a, b in zip(grid, mu, sd)]
    return pd.DataFrame(rows, columns=["muscle", "series", "pct", "mean_pct", "sd_pct", "n"])


def activation_pattern(path, sess, chans, reps_df, refs, phase_bounds, n_pts=101):
    valid = reps_df[reps_df["valid"]]
    series = sorted(valid["series"].unique())
    grid = np.linspace(0, 1, n_pts)
    fig, axes = plt.subplots(1, len(series) + 1, figsize=(4.2 * (len(series) + 1), 3.8), sharey=True)
    axes = np.atleast_1d(axes)
    for ax, s in zip(axes, series + ["todas"]):
        sel = valid if s == "todas" else valid[valid["series"] == s]
        for name, f0, f1 in phase_bounds:
            ax.axvspan(100 * f0, 100 * f1, color=PHASE_COLORS.get(name, "#eee"), alpha=0.4, lw=0)
        for j, c in enumerate(chans):
            ref = refs.get(c.muscle, {}).get("value_mv") or 1.0
            curves = []
            for _, r in sel.iterrows():
                m = (sess.t >= r["t_start"]) & (sess.t < r["t_end"])
                if m.sum() < 10:
                    continue
                tt = (sess.t[m] - r["t_start"]) / (r["t_end"] - r["t_start"])
                curves.append(np.interp(grid, tt, c.env[m]) / ref * 100)
            if not curves:
                continue
            cv = np.array(curves)
            mu, sd = cv.mean(0), cv.std(0)
            ax.plot(grid * 100, mu, color=_mcolor(c.muscle, j), lw=1.6, label=f"{c.muscle} (n={len(cv)})")
            ax.fill_between(grid * 100, mu - sd, mu + sd, color=_mcolor(c.muscle, j), alpha=0.2, lw=0)
        ax.set_title("Todas las series" if s == "todas" else f"Serie {s}", fontsize=10)
        ax.set_xlabel("% de la repetición")
        ax.grid(alpha=0.25)
        ax.legend(fontsize=7)
    axes[0].set_ylabel("Envolvente (% referencia), media ± DE")
    _save(fig, path)


# --- 07 ---------------------------------------------------------------------------------------
def psd_by_stage(path, sess, chans, stages, band):
    order = [s for s in _stage_order(stages) if s.split("#")[0] in ("REST", "MVC", "RECOVERY") or s.startswith("SERIE")]
    fig, axes = plt.subplots(1, len(chans), figsize=(7 * len(chans), 4.2), squeeze=False)
    cmap = plt.cm.tab10
    for ax, c in zip(axes[0], chans):
        for k, s in enumerate(order):
            a, b = stages[s]
            m = (sess.t >= a) & (sess.t < b)
            if m.sum() < 256:
                continue
            f, p = welch(c.y[m], fs=sess.fs, nperseg=int(sess.fs * 0.25))
            sel = (f >= band[0]) & (f <= band[1])
            cum = np.cumsum(p[sel])
            mdf = f[sel][np.searchsorted(cum, cum[-1] / 2)]
            ax.semilogy(f, p, lw=1.1, color=cmap(k % 10), label=f"{s} (MDF {mdf:.0f} Hz)")
            ax.axvline(mdf, color=cmap(k % 10), ls=":", lw=0.8)
        ax.set(title=f"{c.muscle}: densidad espectral (Welch)", xlabel="Frecuencia (Hz)", ylabel="PSD (mV²/Hz)",
               xlim=(0, min(500, sess.fs / 2)))
        ax.legend(fontsize=7)
        ax.grid(alpha=0.25, which="both")
    _save(fig, path)


# --- 08 ---------------------------------------------------------------------------------------
def mdf_fatigue(path, feat):
    muscles = list(dict.fromkeys(feat["muscle"]))
    fig, axes = plt.subplots(1, max(1, len(muscles)), figsize=(6.5 * max(1, len(muscles)), 4), squeeze=False)
    for ax, m in zip(axes[0], muscles):
        v = (feat[(feat["muscle"] == m) & feat["valid"]].groupby(["series", "rep"])["mdf_hz"].mean()
             .reset_index())
        for k, (s, g) in enumerate(v.groupby("series")):
            col = plt.cm.Oranges(0.45 + 0.25 * k)
            ax.plot(g["rep"], g["mdf_hz"], "o", ms=4, color=col)
            if len(g) >= 3:
                reg = linregress(g["rep"], g["mdf_hz"])
                ax.plot(g["rep"], reg.intercept + reg.slope * g["rep"], color=col, lw=2,
                        label=f"serie {s}: media {g['mdf_hz'].mean():.0f} Hz, {reg.slope:+.2f} Hz/rep")
        ax.set(title=f"{m}: frecuencia mediana por repetición", xlabel="repetición", ylabel="MDF (Hz)")
        ax.legend(fontsize=7)
        ax.grid(alpha=0.25)
    _save(fig, path)


# --- 09 ---------------------------------------------------------------------------------------
def onset_latency(path, onsets):
    if onsets.empty:
        return
    o = onsets[onsets["valid"]].dropna(subset=["latency_s_from_rep_start"])
    if "onset_status" in onsets:
        o = o[o["onset_status"] == "ok"]
    muscles = list(dict.fromkeys(onsets["muscle"]))
    series = sorted(onsets["series"].unique())
    fig, ax = plt.subplots(figsize=(7, 4))
    if o.empty:  # Nada medible: se explica en la figura en vez de graficar valores sin sentido
        st = onsets[onsets["valid"]].groupby(["muscle", "onset_status"]).size()
        txt = "\n".join(f"{m}: {s} ({n})" for (m, s), n in st.items())
        ax.axis("off")
        ax.text(0.5, 0.5, "Latencia de inicio no medible en ninguna repetición válida\n\n" + txt
                + "\n\nactivo_al_inicio = la envolvente no bajó del umbral entre repeticiones",
                ha="center", va="center", fontsize=10, transform=ax.transAxes)
        _save(fig, path)
        return
    w = 0.8 / max(1, len(muscles))
    for i, m in enumerate(muscles):
        data = [1e3 * o.loc[(o["muscle"] == m) & (o["series"] == s), "latency_s_from_rep_start"].to_numpy()
                for s in series]
        pos = np.arange(len(series)) + (i - (len(muscles) - 1) / 2) * w
        bp = ax.boxplot(data, positions=pos, widths=w * 0.9, patch_artist=True, showfliers=True)
        for box in bp["boxes"]:
            box.set(facecolor=_mcolor(m, i), alpha=0.5)
        ax.plot([], [], "s", color=_mcolor(m, i), alpha=0.5, label=m)
    ax.axhline(0, color="k", lw=0.8)
    ax.set_xticks(np.arange(len(series)), [f"serie {s}" for s in series])
    ax.set(title="Latencia de inicio desde el inicio de la repetición", ylabel="latencia (ms)")
    ax.legend(fontsize=8)
    ax.grid(alpha=0.25, axis="y")
    _save(fig, path)


def emg_figures(fig_dir, sess, chans, stages, reps_df, feat, onsets, stages_df, refs, phase_names, band,
                phases_cfg=None):
    fig_dir = Path(fig_dir)
    bounds = ([(p["name"], p["start"], p["end"]) for p in phases_cfg] if phases_cfg else
              [(n, k / len(phase_names), (k + 1) / len(phase_names)) for k, n in enumerate(phase_names)])
    pipeline_overview(fig_dir / "01_registro_completo.png", sess, chans, stages, reps_df)
    series_zoom(fig_dir / "02_serie1_repeticiones_fases.png", sess, chans, stages, reps_df, bounds)
    rms_by_stage(fig_dir / "03_rms_por_etapa.png", stages_df, chans, stages)
    boxplot_phases(fig_dir / "04_rms_por_fase.png", feat, stages_df, phase_names)
    boxplot_phase_series(fig_dir / "05_rms_por_fase_y_serie.png", feat, phase_names)
    activation_pattern(fig_dir / "06_patron_activacion_repeticion.png", sess, chans, reps_df, refs, bounds)
    psd_by_stage(fig_dir / "07_espectro_por_etapa.png", sess, chans, stages, band)
    mdf_fatigue(fig_dir / "08_mdf_fatiga.png", feat)
    onset_latency(fig_dir / "09_latencia_inicio.png", onsets)
