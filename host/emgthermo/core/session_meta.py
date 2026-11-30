"""Datos del participante y condiciones de la sesión, guardados en session.json.

Solo datos codificados (nunca el nombre): el consentimiento promete identificar a cada participante por
su código (S01, S02…). Los usa la página (formulario de Captura) y export_dashboard.py.

session.json
  "participant": {"sex", "age", "evaluated_leg", "injury", "notes"}
  "conditions":  {"room_temp_c", "humidity_pct", "camera_distance_m", "emissivity", "reflected_temp_c", "notes"}
"""
from __future__ import annotations

import json
from pathlib import Path

# campo → (tipo, mínimo, máximo) para números; (tipo, opciones) o (tipo, largo máximo) para texto
PARTICIPANT = {
    "sex": ("choice", ["", "Mujer", "Hombre", "Otro"]),
    "age": ("int", 18, 99),
    "evaluated_leg": ("choice", ["", "Derecha", "Izquierda"]),
    "injury": ("text", 200),
    "notes": ("text", 300),
}
CONDITIONS = {
    "room_temp_c": ("float", 10, 40),
    "humidity_pct": ("float", 0, 100),
    "camera_distance_m": ("float", 0.3, 5),
    "emissivity": ("float", 0.5, 1),
    "reflected_temp_c": ("float", 0, 50),
    "notes": ("text", 300),
}
GROUPS = {"participant": PARTICIPANT, "conditions": CONDITIONS}


class MetaError(ValueError):
    pass


def clean(group: str, data: dict) -> dict:
    """Valida y normaliza un grupo; los campos vacíos se guardan como null."""
    schema = GROUPS[group]
    out = {}
    for key, spec in schema.items():
        v = data.get(key)
        if v is None or (isinstance(v, str) and not v.strip()):
            out[key] = None
            continue
        kind = spec[0]
        if kind == "choice":
            if v not in spec[1]:
                raise MetaError(f"{key}: valor no permitido")
            out[key] = v
        elif kind == "text":
            out[key] = str(v).strip()[: spec[1]]
        else:
            try:
                num = int(v) if kind == "int" else float(v)
            except (TypeError, ValueError) as e:
                raise MetaError(f"{key}: debe ser un número") from e
            if not spec[1] <= num <= spec[2]:
                raise MetaError(f"{key}: debe estar entre {spec[1]} y {spec[2]}")
            out[key] = num
    return out


def read(session: str | Path) -> dict:
    p = Path(session) / "session.json"
    meta = json.loads(p.read_text()) if p.exists() else {}
    return {g: {k: (meta.get(g) or {}).get(k) for k in GROUPS[g]} for g in GROUPS}


def write(session: str | Path, updates: dict) -> dict:
    """Actualiza los grupos dados en session.json (escritura atómica) y devuelve ambos grupos."""
    p = Path(session) / "session.json"
    meta = json.loads(p.read_text()) if p.exists() else {}
    for g in GROUPS:
        if g in updates:
            meta[g] = clean(g, updates[g] or {})
    tmp = p.with_suffix(".json.tmp")
    tmp.write_text(json.dumps(meta, indent=2, ensure_ascii=False, default=str))
    tmp.replace(p)
    fill_thermal_index(session, meta.get("conditions") or {})
    return read(session)


def fill_thermal_index(session: str | Path, cond: dict) -> None:
    """Copia las condiciones de la sesión a las columnas vacías de thermal/index.csv."""
    from .layout import thermal_dir

    idx = thermal_dir(session) / "index.csv"
    if not idx.exists():
        return
    import pandas as pd

    df = pd.read_csv(idx, dtype=object)
    cols = {"t_ambient_c": "room_temp_c", "humidity_pct": "humidity_pct", "distance_m": "camera_distance_m",
            "emissivity": "emissivity", "t_reflected_c": "reflected_temp_c"}
    changed = False
    for col, key in cols.items():
        if cond.get(key) is None or col not in df:
            continue
        empty = df[col].isna()
        if empty.any():
            df.loc[empty, col] = str(cond[key])
            changed = True
    if changed:
        df.to_csv(idx, index=False)
