#!/usr/bin/env python3
"""Procesa una sesión completa y escribe los resultados en <sesión>/processed/.

  python analysis/run_emg_pipeline.py --session data/S01_<fecha>
         [--method max_rms] [--segmentation emg_peaks|metronome] [--channels ch1]

Sin video: las repeticiones se segmentan con los picos de la envolvente EMG dentro de cada SERIE_k.

Salidas: processed/qc/qc_report.json y processed/emg/ (reference.json, pipeline.json, tablas/*.csv,
figuras/NN_*.png). Ver processed/README.md.
"""
import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "host"))

from emgthermo.core.layout import qc_report_path  # noqa: E402
from emgthermo.processing.pipeline import run_pipeline  # noqa: E402
from emgthermo.validation.qc import qc_path  # noqa: E402


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--session", required=True, help="carpeta data/<sujeto>_<fecha>")
    ap.add_argument("--method", choices=["mean_valid_peaks", "max_rms", "mvc"], help="normalización")
    ap.add_argument("--segmentation", choices=["emg_peaks", "metronome"],
                    help="forzar el método de segmentación (por defecto: segmentation_priority del protocolo)")
    ap.add_argument("--channels", nargs="+", help="procesar solo estos canales, p. ej. ch1")
    ap.add_argument("--protocol", help="config/protocol_squat.yaml")
    ap.add_argument("--devices", help="config/devices.yaml")
    ap.add_argument("--no-figures", action="store_true")
    a = ap.parse_args(argv)

    session = Path(a.session)
    if not qc_report_path(session).exists():
        qc_path(session, a.devices)
    try:
        run_pipeline(session, a.method, a.segmentation, a.channels,
                     a.protocol, a.devices, make_figures=not a.no_figures)
    except (FileNotFoundError, ValueError) as e:
        print(f"Error: {e}")
        return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())
