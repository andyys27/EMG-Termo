#!/usr/bin/env python3
"""Regenera todos los resultados de una o varias sesiones con un solo comando (Fase 7).

  python analysis/make_report.py                       # todas las sesiones de data/
  python analysis/make_report.py --session data/S01_20261125_133815 [--clean]

Para cada sesión:
  1. QC de la grabación (siempre se recalcula).
  2. Pipeline EMG (processed/emg/).
  3. Termografía (processed/thermal/ e integrado/), si hay thermal/raw/.
  4. Figuras del informe copiadas y numeradas en processed/informe/ (FIGURAS_INFORME) y el informe
     unido Informe_<sujeto>.md/.html/.docx (analysis/build_report.py).
  5. processed/reproducibilidad.json: versión del protocolo, commit de git (y si había cambios sin
     commit), huellas SHA-256 de la configuración y de los datos crudos, versiones de Python y librerías.

--clean borra processed/ antes de empezar para comprobar que todo se regenera desde los datos crudos.
"""
from __future__ import annotations

import argparse
import hashlib
import json
import platform
import shutil
import subprocess
import sys
from datetime import datetime
from importlib import metadata
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "host"))
sys.path.insert(0, str(REPO / "analysis"))

from emgthermo.core import layout  # noqa: E402
from emgthermo.processing.pipeline import run_pipeline  # noqa: E402
from emgthermo.processing.report import write_readme  # noqa: E402
from emgthermo.validation.qc import qc_path  # noqa: E402

# Figuras que van al informe: (origen dentro de processed/, nombre en processed/informe/)
FIGURAS_INFORME = [
    ("emg/figuras/01_registro_completo.png", "Fig01_registro_EMG_completo.png"),
    ("emg/figuras/03_rms_por_etapa.png", "Fig02_RMS_por_etapa.png"),
    ("emg/figuras/04_rms_por_fase.png", "Fig03_RMS_por_fase.png"),
    ("emg/figuras/06_patron_activacion_repeticion.png", "Fig04_patron_activacion_VL_BF.png"),
    ("emg/figuras/08_mdf_fatiga.png", "Fig05_MDF_por_serie.png"),
    ("thermal/figuras/01_montaje_roi.png", "Fig06_termogramas_ROI.png"),
    ("thermal/figuras/02_delta_t.png", "Fig07_deltaT_por_ROI.png"),
    ("integrado/emg_vs_temperatura.png", "Fig08_EMG_vs_temperatura.png"),
]
CONFIGS = ["config/protocol_squat.yaml", "config/devices.yaml", "config/thermal_rois.json",
           "config/quality_thresholds.yaml"]
PACKAGES = ["numpy", "scipy", "pandas", "matplotlib", "pyyaml"]


def sha256(path: Path) -> str | None:
    if not path.exists():
        return None
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(1 << 20), b""):
            h.update(chunk)
    return h.hexdigest()


def git_info() -> dict:
    def run(*args):
        r = subprocess.run(["git", *args], cwd=REPO, capture_output=True, text=True)
        return r.stdout.strip() if r.returncode == 0 else None

    status = run("status", "--porcelain")
    return {"commit": run("rev-parse", "HEAD"), "branch": run("rev-parse", "--abbrev-ref", "HEAD"),
            "uncommitted_changes": bool(status), "changed_files": status.splitlines() if status else []}


def versions() -> dict:
    out = {"python": platform.python_version()}
    for p in PACKAGES:
        try:
            out[p] = metadata.version(p)
        except metadata.PackageNotFoundError:
            out[p] = None
    return out


def process(session: Path, clean: bool) -> dict:
    print(f"\n=== {session.name} ===")
    proc = session / layout.PROCESSED_DIR
    if clean and proc.exists():
        shutil.rmtree(proc)
        print("processed/ borrado (--clean)")
    steps = {}
    qc = qc_path(session)
    steps["qc"] = qc.get("verdict")
    out = run_pipeline(session)
    steps["emg"] = {"n_reps": out["meta"]["n_reps"], "n_valid_reps": out["meta"]["n_valid_reps"],
                    "warnings": out["meta"]["warnings"]}
    if layout.thermal_raw_dir(session).is_dir():
        import run_thermal_analysis

        steps["thermal"] = run_thermal_analysis.main(["--session", str(session)])
    copied = []
    dst = proc / "informe"
    if dst.exists():
        shutil.rmtree(dst)
    dst.mkdir(parents=True)
    for src, name in FIGURAS_INFORME:
        if (proc / src).exists():
            shutil.copy2(proc / src, dst / name)
            copied.append(name)
    manifest = {
        "generated": datetime.now().astimezone().isoformat(timespec="seconds"),
        "command": " ".join([Path(sys.argv[0]).name, *sys.argv[1:]]),
        "session": session.name,
        "protocol_version": out["meta"].get("protocol_version"),
        "git": git_info(),
        "versions": versions(),
        "config_sha256": {c: sha256(REPO / c) for c in CONFIGS},
        "session_files_sha256": {f.name: sha256(f) for f in sorted(session.iterdir())
                                 if f.is_file() and f.suffix in (".csv", ".json", ".yaml")},
        "thermal_raw_sha256": {f.name: sha256(f) for f in sorted(layout.thermal_raw_dir(session).glob("*.csv"))}
        if layout.thermal_raw_dir(session).is_dir() else {},
        "steps": steps,
        "report_figures": copied,
    }
    (proc / "reproducibilidad.json").write_text(json.dumps(manifest, indent=2, ensure_ascii=False))
    write_readme(session)
    import build_report  # Informe unido (md, html, docx) con las figuras recién copiadas

    build_report.main(["--session", str(session)])
    if manifest["git"]["uncommitted_changes"]:
        print("⚠ Hay cambios sin commit: el commit registrado no reproduce exactamente estos resultados")
    print(f"Figuras del informe: {len(copied)} en {dst}")
    return manifest


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--session", nargs="+", help="carpetas data/<sujeto>_<fecha> (por defecto: todas)")
    ap.add_argument("--clean", action="store_true", help="borrar processed/ antes de regenerar")
    a = ap.parse_args(argv)
    sessions = [Path(s) for s in a.session] if a.session else sorted(
        p for p in (REPO / "data").glob("*_*") if (p / "emg_raw.csv").exists())
    if not sessions:
        print("No hay sesiones en data/")
        return 1
    failed = []
    for s in sessions:
        try:
            process(s, a.clean)
        except Exception as e:  # noqa: BLE001  Una sesión rota no detiene las demás
            print(f"✗ {s.name}: {e}")
            failed.append(s.name)
    print(f"\nSesiones procesadas: {len(sessions) - len(failed)}/{len(sessions)}"
          + (f"; con error: {', '.join(failed)}" if failed else ""))
    return 1 if failed else 0


if __name__ == "__main__":
    sys.exit(main())
