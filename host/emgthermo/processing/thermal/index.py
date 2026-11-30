"""thermal/index.csv: una fila por captura (un CSV de matriz exportado).

Columnas: file, jpg, moment, view, t_pc_s, emissivity, t_ambient_c, t_reflected_c, distance_m,
humidity_pct, note.  `moment` es T1 … T7 (protocolo v2.0) o BASELINE (capturas repetidas en
reposo para la incertidumbre); `view` es ANT o POS. Se llenan a mano (los parámetros salen del
recuadro de la imagen: ε, temperatura reflejada, ambiente, humedad y distancia).
`t_pc_s` se toma de events.csv (THERMAL_<momento>) si se deja vacío.
"""
from __future__ import annotations

from pathlib import Path

import pandas as pd

from ...core import layout

COLUMNS = ["file", "jpg", "moment", "view", "t_pc_s", "emissivity", "t_ambient_c", "t_reflected_c",
           "distance_m", "humidity_pct", "note"]
MOMENTS = ("BASELINE", "T1", "T2", "T3", "T4", "T5", "T6", "T7")


def index_path(session: str | Path) -> Path:
    return layout.thermal_dir(session) / layout.THERMAL_INDEX


def build_index(session: str | Path, emissivity: float | None = None) -> pd.DataFrame:
    """Crea o actualiza index.csv: agrega los CSV nuevos de thermal/raw/ sin tocar lo ya llenado."""
    from .loader import paired_jpg

    session = Path(session)
    raw = layout.thermal_raw_dir(session)
    path = index_path(session)
    old = pd.read_csv(path, dtype={"file": str}) if path.exists() else pd.DataFrame(columns=COLUMNS)
    for c in COLUMNS:
        if c not in old.columns:
            old[c] = pd.NA
    known = set(old["file"].astype(str))
    new = []
    for csv in sorted(raw.glob("*.csv")):
        rel = csv.relative_to(layout.thermal_dir(session)).as_posix()
        if rel in known:
            continue
        jpg = paired_jpg(csv)
        new.append({"file": rel, "jpg": jpg.relative_to(layout.thermal_dir(session)).as_posix() if jpg else pd.NA,
                    "emissivity": emissivity})
    df = pd.concat([old[COLUMNS], pd.DataFrame(new, columns=COLUMNS)], ignore_index=True) if new else old[COLUMNS]
    path.parent.mkdir(parents=True, exist_ok=True)
    df.to_csv(path, index=False)
    return df


def fill_times(df: pd.DataFrame, events: pd.DataFrame) -> pd.DataFrame:
    """t_pc_s vacío ← hora del evento THERMAL_<momento> (THERMAL_T1 … THERMAL_T7) en events.csv."""
    df = df.copy()
    for i, row in df.iterrows():
        if pd.notna(row["t_pc_s"]) or pd.isna(row["moment"]):
            continue
        prefix = f"THERMAL_{str(row['moment']).split('_')[0]}"
        hit = events.loc[events["event"].astype(str).str.startswith(prefix), "t_pc_s"]
        if not hit.empty:
            df.at[i, "t_pc_s"] = float(hit.iloc[0])
    return df
