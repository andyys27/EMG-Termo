"""Plantillas de protocolo de captura: qué etapas se marcan, en qué orden y cuándo se toma cada termograma.

El protocolo deja de estar fijo en el código. Una plantilla es un YAML en config/protocols/:

    id: sentadilla_v2
    name: Sentadilla parcial (protocolo v2.0)
    description: ...
    builtin: true                 # Las integradas no se editan desde la página
    stages:                       # En orden; un evento puede repetirse (PAUSA)
      - { event: REST, label: Reposo, duration_s: 15, role: rest }
    thermal:                      # Momentos térmicos; `at` los coloca antes o después de una etapa
      - { name: T1, when: antes del reposo, at: { stage: REST, pos: before } }

Roles de etapa (los usa el análisis para no depender de los nombres):
  rest      línea base para el onset
  mvc       contracción voluntaria máxima (normalización %CVM)
  task      donde se buscan repeticiones (antes: SERIE_k)
  pause, recovery, other

«libre» no es un archivo: no tiene etapas ni momentos y el usuario crea sus marcas durante la captura.
Cada sesión guarda en session.json la plantilla con la que se capturó (protocol_template), así el
análisis sigue funcionando aunque la plantilla cambie después.
"""
from __future__ import annotations

import re
from pathlib import Path

import yaml

ROLES = ["rest", "mvc", "task", "pause", "recovery", "other"]
POSITIONS = ["before", "after"]
EVENT_RE = re.compile(r"^[A-Z][A-Z0-9_]{0,19}$")
MOMENT_RE = re.compile(r"^[A-Za-z0-9_]{1,12}$")
ID_RE = re.compile(r"^[a-z0-9][a-z0-9_-]{0,39}$")
# Eventos que escribe el sistema: una etapa no puede llamarse así
RESERVED = {"EMG", "PREP", "SYSTEM", "CLOCK", "ARM", "NOTE", "MARK", "THERMAL", "ELECTRODES", "ACTIVITY"}
FREE_ID = "libre"
FREE = {"id": FREE_ID, "name": "Libre (sin protocolo)", "builtin": True, "stages": [], "thermal": [],
        "description": "Sin etapas predefinidas: creas las etapas y las marcas térmicas durante la captura."}


class ProtocolError(ValueError):
    pass


def check_event(name: str) -> str:
    """Valida el nombre de una etapa (se escribe en events.csv como <NOMBRE>_START / _END)."""
    name = str(name).strip().upper().replace(" ", "_")
    if not EVENT_RE.match(name) or name.split("_")[0] in RESERVED or name.endswith(("_START", "_END")):
        raise ProtocolError(f"nombre de etapa no válido: {name!r} (MAYÚSCULAS, números y _, máx. 20)")
    return name


def check_moment(name: str) -> str:
    name = str(name).strip()
    if not MOMENT_RE.match(name):
        raise ProtocolError(f"nombre de momento térmico no válido: {name!r} (letras, números y _, máx. 12)")
    return name


def clean(data: dict, builtin: bool = False) -> dict:
    """Valida y normaliza una plantilla. Lanza ProtocolError con un mensaje legible."""
    pid = str(data.get("id", "")).strip().lower()
    if not ID_RE.match(pid) or pid == FREE_ID:
        raise ProtocolError("id no válido (minúsculas, números, - y _)")
    name = str(data.get("name") or "").strip()[:80]
    if not name:
        raise ProtocolError("falta el nombre")
    stages = []
    for i, s in enumerate(data.get("stages") or []):
        ev = check_event(s.get("event", ""))
        role = s.get("role") or "other"
        if role not in ROLES:
            raise ProtocolError(f"etapa {i + 1}: rol no válido ({role})")
        dur = s.get("duration_s")
        try:
            dur = None if dur in (None, "") else float(dur)
        except (TypeError, ValueError) as e:
            raise ProtocolError(f"etapa {i + 1}: duración no numérica") from e
        if dur is not None and not 0 < dur <= 3600:
            raise ProtocolError(f"etapa {i + 1}: la duración debe estar entre 0 y 3600 s")
        st = {"event": ev, "label": str(s.get("label") or ev).strip()[:40], "duration_s": dur, "role": role}
        if s.get("max_reps") not in (None, ""):
            st["max_reps"] = int(s["max_reps"])
        stages.append(st)
    if len(stages) > 40:
        raise ProtocolError("máximo 40 etapas")
    events = {s["event"] for s in stages}
    thermal, seen = [], set()
    for m in data.get("thermal") or []:
        mname = check_moment(m.get("name", ""))
        if mname in seen:
            raise ProtocolError(f"momento térmico repetido: {mname}")
        seen.add(mname)
        item = {"name": mname, "when": str(m.get("when") or "").strip()[:80]}
        at = m.get("at")
        if at and at.get("stage"):
            if at["stage"] not in events:
                raise ProtocolError(f"{mname}: la etapa {at['stage']} no está en el protocolo")
            if at.get("pos", "before") not in POSITIONS:
                raise ProtocolError(f"{mname}: posición no válida")
            item["at"] = {"stage": at["stage"], "pos": at.get("pos", "before")}
        thermal.append(item)
    if len(thermal) > 30:
        raise ProtocolError("máximo 30 momentos térmicos")
    return {"id": pid, "name": name, "description": str(data.get("description") or "").strip()[:300],
            "builtin": bool(builtin), "stages": stages, "thermal": thermal}


def thermal_event(moment: str) -> str:
    return f"THERMAL_{moment}"


class Library:
    """Plantillas en una carpeta. Las integradas (builtin: true) no se pueden sobrescribir ni borrar."""

    def __init__(self, folder: Path):
        self.folder = Path(folder)

    def _path(self, pid: str) -> Path:
        if not ID_RE.match(pid):
            raise ProtocolError("id no válido")
        return self.folder / f"{pid}.yaml"

    def list(self) -> list[dict]:
        out = [FREE]
        for p in sorted(self.folder.glob("*.yaml")):
            try:
                raw = yaml.safe_load(p.read_text()) or {}
                out.append(clean(raw, builtin=raw.get("builtin", False)))
            except (ProtocolError, yaml.YAMLError):
                continue  # Una plantilla dañada no debe tumbar la lista
        return out

    def get(self, pid: str) -> dict:
        if pid == FREE_ID:
            return dict(FREE)
        p = self._path(pid)
        if not p.exists():
            raise ProtocolError(f"no existe la plantilla {pid}")
        raw = yaml.safe_load(p.read_text()) or {}
        return clean(raw, builtin=raw.get("builtin", False))

    def save(self, data: dict) -> dict:
        tpl = clean(data)
        p = self._path(tpl["id"])
        if p.exists() and (yaml.safe_load(p.read_text()) or {}).get("builtin"):
            raise ProtocolError("las plantillas integradas no se editan: duplícala con otro id")
        self.folder.mkdir(parents=True, exist_ok=True)
        tmp = p.with_suffix(".tmp")
        tmp.write_text(yaml.safe_dump(tpl, allow_unicode=True, sort_keys=False))
        tmp.replace(p)
        return tpl

    def delete(self, pid: str) -> None:
        p = self._path(pid)
        if not p.exists():
            raise ProtocolError(f"no existe la plantilla {pid}")
        if (yaml.safe_load(p.read_text()) or {}).get("builtin"):
            raise ProtocolError("las plantillas integradas no se borran")
        p.unlink()


def default_library(repo: Path) -> Library:
    return Library(Path(repo) / "config" / "protocols")


def roles(template: dict | None) -> dict[str, list[str]]:
    """rol → eventos de etapa, para el análisis."""
    out: dict[str, list[str]] = {r: [] for r in ROLES}
    for s in (template or {}).get("stages", []):
        if s["event"] not in out[s["role"]]:
            out[s["role"]].append(s["event"])
    return out
