"""Estructura de carpetas de una sesión (única fuente de verdad para las rutas).

data/<sujeto>_<AAAAMMDD_HHMMSS>/
    emg_raw.csv, frames.csv, events.csv, session.json   EMG y eventos (los escribe el lanzador)
    thermal/
        raw/                             Exportación de AnalyzIR (FOTRIC TK6) tal como sale (no renombrar):
                                         IR_*.jpg, <nombre>.csv (matriz de temperaturas), reporte .txt
        index.csv                        Una fila por captura: archivo, momento, vista, metadatos
    processed/
        README.md                        Índice de resultados (lo regenera cada script)
        qc/qc_report.json                Control de calidad de la grabación
        emg/                             Pipeline EMG: reference.json, pipeline.json,
            tablas/                      features_phase, onsets, reps, stats_by_phase, summary_stages
            figuras/                     NN_*.png numeradas en el orden del informe
        thermal/                         Termografía
            tablas/                      roi_stats, delta_t
            figuras/                     ΔT por ROI, montaje con ROI
            previews/                    Una vista previa por captura (cuadrícula en px y ROI)
        integrado/                       EMG vs temperatura por momento termográfico
"""
from __future__ import annotations

from pathlib import Path

THERMAL_DIR = "thermal"
THERMAL_RAW_DIR = "thermal/raw"
PROCESSED_DIR = "processed"
PROCESSED_THERMAL_DIR = "processed/thermal"
PROCESSED_EMG_DIR = "processed/emg"
PROCESSED_QC = "processed/qc/qc_report.json"
PROCESSED_INTEGRATED_DIR = "processed/integrado"

THERMAL_INDEX = "index.csv"


def ensure_dirs(session: str | Path) -> None:
    """Crea las subcarpetas de captura de una sesión (no toca lo que ya existe)."""
    s = Path(session)
    for d in (THERMAL_RAW_DIR,):
        (s / d).mkdir(parents=True, exist_ok=True)


def thermal_dir(session: str | Path) -> Path:
    return Path(session) / THERMAL_DIR


def thermal_raw_dir(session: str | Path) -> Path:
    return Path(session) / THERMAL_RAW_DIR


def processed_thermal_dir(session: str | Path) -> Path:
    return Path(session) / PROCESSED_THERMAL_DIR


def processed_emg_dir(session: str | Path) -> Path:
    return Path(session) / PROCESSED_EMG_DIR


def qc_report_path(session: str | Path) -> Path:
    return Path(session) / PROCESSED_QC


def processed_integrated_dir(session: str | Path) -> Path:
    return Path(session) / PROCESSED_INTEGRATED_DIR


def out_dirs(base: Path) -> tuple[Path, Path]:
    """Crea y devuelve (tablas/, figuras/) dentro de `base`."""
    t, f = base / "tablas", base / "figuras"
    t.mkdir(parents=True, exist_ok=True)
    f.mkdir(parents=True, exist_ok=True)
    return t, f
