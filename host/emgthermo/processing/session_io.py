"""Lectura de una sesión grabada y base de tiempo común.

Tiempo de sesión (s) = hora de la PC − hora de EMG_START. El EMG (reloj del nodo) se pasa a la
hora de la PC con el modelo de reloj de session.json; los eventos ya están en hora de la PC.
"""
from __future__ import annotations

import json
from dataclasses import dataclass, field
from pathlib import Path

import numpy as np
import pandas as pd

from ..core.clock_sync import ClockModel


@dataclass
class SessionData:
    folder: Path
    raw: pd.DataFrame
    events: pd.DataFrame          # t_pc_s, event, detail, t_s
    meta: dict
    t: np.ndarray                 # tiempo de sesión de cada muestra (s)
    fs: float
    os_factor: int
    t_zero_pc_s: float
    frames: pd.DataFrame | None = None
    channels: list[str] = field(default_factory=list)

    def event_time(self, name: str, which: str = "first") -> float | None:
        s = self.events.loc[self.events["event"] == name, "t_s"]
        if s.empty:
            return None
        return float(s.iloc[0] if which == "first" else s.iloc[-1])

    def stage_windows(self) -> dict[str, tuple[float, float]]:
        """{ETAPA: (inicio, fin)} emparejando cada <ETAPA>_START con el siguiente <ETAPA>_END.

        Si una etapa se repite (p. ej. tres PAUSA), la primera conserva su nombre y las demás se
        llaman ETAPA#2, ETAPA#3… (base_stage() devuelve el nombre sin el sufijo).
        """
        out: dict[str, tuple[float, float]] = {}
        open_: dict[str, float] = {}
        count: dict[str, int] = {}
        ev = self.events.sort_values("t_s", kind="stable")
        for name, t in zip(ev["event"].astype(str), ev["t_s"].astype(float)):
            if name.endswith("_START"):
                open_[name[:-6]] = t
            elif name.endswith("_END") and name[:-4] in open_:
                stem = name[:-4]
                a = open_.pop(stem)
                if t > a:
                    count[stem] = count.get(stem, 0) + 1
                    out[stem if count[stem] == 1 else f"{stem}#{count[stem]}"] = (a, t)
        return out


def base_stage(name: str) -> str:
    """'PAUSA#2' → 'PAUSA'."""
    return name.split("#", 1)[0]


def load_session(folder: str | Path) -> SessionData:
    folder = Path(folder)
    raw = pd.read_csv(folder / "emg_raw.csv")
    events = pd.read_csv(folder / "events.csv") if (folder / "events.csv").exists() else \
        pd.DataFrame(columns=["t_pc_s", "event", "detail"])
    meta = json.loads((folder / "session.json").read_text()) if (folder / "session.json").exists() else {}
    frames = pd.read_csv(folder / "frames.csv") if (folder / "frames.csv").exists() else None
    info = meta.get("device_info") or {}
    fs = float(meta.get("fs_hz") or info.get("fs_hz") or 2000)
    os_f = int(meta.get("os_factor") or info.get("os") or 8)

    raw = raw.sort_values("t_us", kind="stable").drop_duplicates("t_us").reset_index(drop=True)
    clock = meta.get("clock")
    if clock:
        model = ClockModel(clock["offset_us"], clock["t_ref_dev_us"], clock.get("drift_ppm", 0.0), clock["rtt_us"])
        t_pc = model.dev_to_pc_us(raw["t_us"].to_numpy()) / 1e6
    else:  # Sin sincronía: se ancla la primera muestra a EMG_START
        t_pc = None
    ev_start = events.loc[events["event"] == "EMG_START", "t_pc_s"]
    if t_pc is None:
        t0 = float(ev_start.iloc[0]) if not ev_start.empty else 0.0
        t_pc = t0 + (raw["t_us"].to_numpy() - raw["t_us"].iloc[0]) / 1e6
    t_zero = float(ev_start.iloc[0]) if not ev_start.empty else float(t_pc[0])
    events = events.copy()
    events["t_s"] = events["t_pc_s"].astype(float) - t_zero
    channels = [c for c in raw.columns if c.startswith("ch")]
    return SessionData(folder, raw, events, meta, np.asarray(t_pc) - t_zero, fs, os_f, t_zero, frames, channels)
