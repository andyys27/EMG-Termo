"""API local del agente (FastAPI). La página (en Vercel o en `npm run dev`) habla con ella en
http://127.0.0.1:8765. Solo escucha en localhost: nadie en la red del laboratorio la alcanza.

Seguridad: cualquier página que abra el navegador podría intentar llamar a localhost. Por eso:
  - cada petición lleva el encabezado X-Agent-Token (el WebSocket, ?token=); el token se imprime
    al arrancar y la página lo pide una vez;
  - CORS solo admite los orígenes configurados (la URL de Vercel y los de desarrollo);
  - el encabezado personalizado obliga al navegador a hacer preflight, así que otra página no puede
    ni siquiera enviar la orden.
"""
from __future__ import annotations

import asyncio
import contextlib
import io
import json
import re
import secrets
import shutil
import sys
import threading
import traceback
import uuid
from pathlib import Path

from fastapi import Depends, FastAPI, File, Header, HTTPException, Query, UploadFile, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from pydantic import BaseModel, Field

from ..core import layout, protocols
from ..core.node import NodeError
from .controller import AgentError, Controller

SESSION_RE = re.compile(r"^[A-Za-z0-9_-]+$")
UPLOAD_EXT = {".csv", ".jpg", ".jpeg", ".txt"}
LEGACY_MOMENTS = ["BASELINE", "T1", "T2", "T3", "T4", "T5", "T6", "T7"]  # Sesiones sin plantilla (S01)
VIEWS = ["", "ANT", "POS"]
MAX_UPLOAD = 20 * 1024 * 1024


class Jobs:
    """Un trabajo a la vez (procesar, analizar termografía, publicar), con su salida capturada."""

    def __init__(self):
        self.jobs: dict[str, dict] = {}
        self.busy = threading.Lock()

    def run(self, label: str, fn) -> str:
        if not self.busy.acquire(blocking=False):
            raise HTTPException(409, "Ya hay un proceso en curso; espera a que termine")
        jid = uuid.uuid4().hex[:10]
        job = self.jobs[jid] = {"id": jid, "label": label, "state": "running", "log": ""}

        def work():
            buf = io.StringIO()
            try:
                with contextlib.redirect_stdout(buf), contextlib.redirect_stderr(buf):
                    fn()
                job["state"] = "done"
            except BaseException as e:  # noqa: BLE001
                buf.write("\n" + "".join(traceback.format_exception_only(type(e), e)))
                job["state"] = "error"
            finally:
                job["log"] = buf.getvalue()[-20000:]
                self.busy.release()

        threading.Thread(target=work, daemon=True, name=f"job-{jid}").start()
        return jid


class ConnectBody(BaseModel):
    subject: str = Field(pattern=r"^[A-Za-z0-9_-]{1,20}$")
    host: str | None = Field(default=None, max_length=64)
    port: int = 5006
    sim: bool = False
    protocol: str = Field(default=protocols.FREE_ID, max_length=40)


class EventBody(BaseModel):
    name: str = Field(max_length=40)
    detail: str = Field(default="", max_length=200)


class StageBody(BaseModel):
    stage: str = Field(max_length=20)


class CaptureBody(BaseModel):
    moment: str = ""
    view: str = ""
    note: str = Field(default="", max_length=200)


def create_app(repo: Path, data_dir: Path, token: str, origins: list[str]) -> FastAPI:
    ctl = Controller(repo, data_dir)
    jobs = Jobs()
    @contextlib.asynccontextmanager
    async def lifespan(_app):
        yield
        ctl.shutdown()  # Al cerrar el agente, cerrar la sesión abierta para no perder datos

    app = FastAPI(title="EMG-Termo agente", docs_url=None, redoc_url=None, openapi_url=None, lifespan=lifespan)
    # allow_private_network: Chrome pide permiso explícito cuando una página https llama a localhost
    app.add_middleware(CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST", "PUT", "DELETE"],
                       allow_headers=["X-Agent-Token", "Content-Type"], allow_private_network=True, max_age=600)
    app.state.ctl = ctl

    def auth(x_agent_token: str = Header(default="")):
        if not secrets.compare_digest(x_agent_token, token):
            raise HTTPException(401, "Token del agente inválido")

    def session_dir(name: str) -> Path:
        if not SESSION_RE.match(name) or not (data_dir / name / "emg_raw.csv").exists():
            raise HTTPException(404, "Sesión no encontrada")
        return data_dir / name

    def guard(fn, *a, **k):
        try:
            return fn(*a, **k)
        except (AgentError, NodeError) as e:
            raise HTTPException(400, str(e)) from e

    # --- salud (sin token: solo dice que el agente existe) ---------------------------------------------
    @app.get("/api/health")
    def health():
        return {"agent": "emg-termo", "version": 1}

    @app.get("/api/auth", dependencies=[Depends(auth)])
    def check_auth():
        return {"ok": True}

    # --- captura -----------------------------------------------------------------------------------------
    @app.get("/api/status", dependencies=[Depends(auth)])
    def status():
        return ctl.status()

    @app.post("/api/connect", dependencies=[Depends(auth)])
    def connect(b: ConnectBody):
        return guard(ctl.connect, b.subject, b.host, b.port, b.sim, b.protocol)

    # --- plantillas de protocolo -------------------------------------------------------------------------
    def pguard(fn, *a):
        try:
            return fn(*a)
        except protocols.ProtocolError as e:
            raise HTTPException(400, str(e)) from e

    @app.get("/api/protocols", dependencies=[Depends(auth)])
    def protocol_list():
        return ctl.library.list()

    @app.put("/api/protocols/{pid}", dependencies=[Depends(auth)])
    def protocol_save(pid: str, body: dict):
        if body.get("id") != pid:
            raise HTTPException(400, "El id de la ruta y el del cuerpo no coinciden")
        return pguard(ctl.library.save, body)

    @app.delete("/api/protocols/{pid}", dependencies=[Depends(auth)])
    def protocol_delete(pid: str):
        pguard(ctl.library.delete, pid)
        return {"ok": True}

    @app.post("/api/arm", dependencies=[Depends(auth)])
    def arm():
        return guard(ctl.arm)

    @app.post("/api/preview/start", dependencies=[Depends(auth)])
    def preview_start():
        return guard(ctl.preview_start)

    @app.post("/api/preview/stop", dependencies=[Depends(auth)])
    def preview_stop():
        return guard(ctl.preview_stop)

    @app.post("/api/start", dependencies=[Depends(auth)])
    def start():
        return guard(ctl.start)

    @app.post("/api/toggle", dependencies=[Depends(auth)])
    def toggle(b: StageBody):
        return guard(ctl.toggle, b.stage)

    @app.post("/api/event", dependencies=[Depends(auth)])
    def event(b: EventBody):
        return guard(ctl.event, b.name, b.detail)

    @app.post("/api/finish", dependencies=[Depends(auth)])
    def finish():
        return guard(ctl.finish)

    @app.websocket("/api/live")
    async def live(ws: WebSocket, token_q: str = Query(default="", alias="token")):
        origin = ws.headers.get("origin", "")
        if not secrets.compare_digest(token_q, token) or (origin and origin not in origins):
            await ws.close(code=4401)
            return
        await ws.accept()
        idx, last = 0, None
        try:
            while True:
                tap = ctl.live
                if tap is not last:  # Cambió la fuente (vista previa → grabación): empezar de cero
                    idx, last = 0, tap
                if tap is not None:
                    idx, items = tap.since(idx)
                    if items:
                        await ws.send_text(json.dumps({"frames": items}))
                else:
                    idx = 0
                await asyncio.sleep(0.05)
        except (WebSocketDisconnect, RuntimeError):
            return

    # --- sesiones y termografía ------------------------------------------------------------------------
    @app.get("/api/sessions", dependencies=[Depends(auth)])
    def sessions():
        out = []
        for d in sorted(data_dir.glob("*_*"), reverse=True):
            if not (d / "emg_raw.csv").exists():
                continue
            meta = json.loads((d / "session.json").read_text()) if (d / "session.json").exists() else {}
            out.append({"name": d.name, "subject": meta.get("subject", d.name.split("_")[0]),
                        "created": meta.get("created"),
                        "thermal_files": len(list(layout.thermal_raw_dir(d).glob("*.csv"))) if layout.thermal_raw_dir(d).is_dir() else 0,
                        "processed": (d / "processed" / "emg" / "tablas" / "summary_stages.csv").exists(),
                        "qc": (json.loads(layout.qc_report_path(d).read_text()).get("verdict")
                               if layout.qc_report_path(d).exists() else None)})
        return out

    def thermal_rows(sd: Path) -> list[dict]:
        import pandas as pd

        from ..processing.thermal.index import build_index, fill_times

        idx = build_index(sd)
        ev = sd / "events.csv"
        if ev.exists():
            idx = fill_times(idx, pd.read_csv(ev))
        rows = []
        prev = layout.processed_thermal_dir(sd) / "previews"
        for r in idx.to_dict("records"):
            stem = Path(str(r["file"])).stem
            rows.append({"file": r["file"], "jpg": None if pd.isna(r["jpg"]) else r["jpg"],
                         "moment": "" if pd.isna(r["moment"]) else r["moment"],
                         "view": "" if pd.isna(r["view"]) else r["view"],
                         "note": "" if pd.isna(r["note"]) else r["note"],
                         "has_preview": (prev / f"preview_{stem}.png").exists(), "stem": stem})
        return rows

    def session_moments(sd: Path) -> list[str]:
        """Momentos sugeridos: los de la plantilla de la sesión y los marcados en events.csv."""
        meta = json.loads((sd / "session.json").read_text()) if (sd / "session.json").exists() else {}
        tpl = meta.get("protocol_template")
        out = [m["name"] for m in tpl.get("thermal", [])] if tpl else list(LEGACY_MOMENTS)
        ev = sd / "events.csv"
        if ev.exists():
            import pandas as pd

            for e in pd.read_csv(ev)["event"].astype(str):
                if e.startswith("THERMAL_") and e[8:] not in out:
                    out.append(e[8:])
        return out

    @app.get("/api/sessions/{name}/thermal", dependencies=[Depends(auth)])
    def thermal_list(name: str):
        sd = session_dir(name)
        return {"captures": thermal_rows(sd), "moments": session_moments(sd), "views": VIEWS[1:]}

    @app.post("/api/sessions/{name}/thermal", dependencies=[Depends(auth)])
    async def thermal_upload(name: str, files: list[UploadFile] = File(...)):
        sd = session_dir(name)
        raw = layout.thermal_raw_dir(sd)
        raw.mkdir(parents=True, exist_ok=True)
        saved = []
        for f in files:
            fname = Path(f.filename or "").name
            if Path(fname).suffix.lower() not in UPLOAD_EXT or not re.fullmatch(r"[\w.\- ]{1,120}", fname):
                raise HTTPException(400, f"Archivo no permitido: {fname!r} (solo .csv, .jpg, .txt)")
            data = await f.read(MAX_UPLOAD + 1)
            if len(data) > MAX_UPLOAD:
                raise HTTPException(413, f"{fname} pesa más de 20 MB")
            (raw / fname).write_bytes(data)
            saved.append(fname)
        return {"saved": saved, "captures": thermal_rows(sd)}

    @app.put("/api/sessions/{name}/thermal/{stem}", dependencies=[Depends(auth)])
    def thermal_assign(name: str, stem: str, b: CaptureBody):
        import pandas as pd

        from ..processing.thermal.index import build_index, index_path

        sd = session_dir(name)
        if b.view not in VIEWS:
            raise HTTPException(400, "Vista no válida")
        if b.moment:
            pguard(protocols.check_moment, b.moment)
        idx = build_index(sd).astype({"moment": object, "view": object, "note": object})
        m = idx["file"].astype(str).map(lambda f: Path(f).stem) == stem
        if not m.any():
            raise HTTPException(404, "Captura no encontrada")
        idx.loc[m, "moment"] = b.moment or pd.NA
        idx.loc[m, "view"] = b.view or pd.NA
        idx.loc[m, "note"] = b.note or pd.NA
        idx.to_csv(index_path(sd), index=False)
        return {"captures": thermal_rows(sd)}

    @app.get("/api/sessions/{name}/preview/{stem}.png")
    def thermal_preview(name: str, stem: str, token_q: str = Query(default="", alias="token")):
        if not secrets.compare_digest(token_q, token):
            raise HTTPException(401, "Token del agente inválido")
        if not re.fullmatch(r"[\w.\- ]{1,120}", stem):
            raise HTTPException(400, "Nombre no válido")
        p = layout.processed_thermal_dir(session_dir(name)) / "previews" / f"preview_{stem}.png"
        if not p.exists():
            raise HTTPException(404, "Sin vista previa: analiza la termografía primero")
        return FileResponse(p, media_type="image/png", headers={"Cache-Control": "no-store"})

    @app.get("/api/sessions/{name}/meta", dependencies=[Depends(auth)])
    def meta_get(name: str):
        from ..core import session_meta

        active = ctl.session and ctl.session.folder.name == name
        if active:  # La sesión abierta todavía no ha escrito session.json: leer de memoria
            m = ctl.session.meta
            return {g: {k: (m.get(g) or {}).get(k) for k in session_meta.GROUPS[g]} for g in session_meta.GROUPS}
        if not SESSION_RE.match(name) or not (data_dir / name / "session.json").exists():
            raise HTTPException(404, "Sesión no encontrada")
        return session_meta.read(data_dir / name)

    @app.put("/api/sessions/{name}/meta", dependencies=[Depends(auth)])
    def meta_put(name: str, body: dict):
        """Datos del participante y condiciones. Funciona con la sesión abierta y con sesiones pasadas."""
        from ..core import session_meta

        try:
            if ctl.session and ctl.session.folder.name == name:
                with ctl.lock:
                    for g in session_meta.GROUPS:
                        if g in body:
                            ctl.session.meta[g] = session_meta.clean(g, body[g] or {})
                    ctl.session.save()
                    session_meta.fill_thermal_index(ctl.session.folder, ctl.session.meta.get("conditions") or {})
                return meta_get(name)
            if not SESSION_RE.match(name) or not (data_dir / name / "session.json").exists():
                raise HTTPException(404, "Sesión no encontrada")
            return session_meta.write(data_dir / name, body)
        except session_meta.MetaError as e:
            raise HTTPException(400, str(e)) from e

    @app.get("/api/rois", dependencies=[Depends(auth)])
    def rois_get():
        return json.loads((repo / "config" / "thermal_rois.json").read_text())

    @app.put("/api/rois", dependencies=[Depends(auth)])
    def rois_put(body: dict):
        """Solo cambia x, y, w, h de las ROI rectangulares existentes; el resto del archivo se conserva."""
        path = repo / "config" / "thermal_rois.json"
        cfg = json.loads(path.read_text())
        changed = 0
        for view, v in body.get("views", {}).items():
            for r_new in v.get("rois", []):
                for r in cfg.get("views", {}).get(view, {}).get("rois", []):
                    if r.get("name") == r_new.get("name") and r.get("type") == "rect":
                        for k in ("x", "y", "w", "h"):
                            val = r_new.get(k)
                            if not isinstance(val, int) or not 0 <= val <= 2000:
                                raise HTTPException(400, f"{r['name']}.{k} debe ser un entero entre 0 y 2000")
                            r[k] = val
                        changed += 1
        shutil.copy2(path, path.with_suffix(".json.bak"))
        path.write_text(json.dumps(cfg, ensure_ascii=False, indent=2) + "\n")
        return {"changed": changed, "rois": cfg}

    # --- procesamiento ---------------------------------------------------------------------------------
    sys.path.insert(0, str(repo / "analysis"))

    @app.post("/api/sessions/{name}/thermal/analyze", dependencies=[Depends(auth)])
    def thermal_analyze(name: str):
        sd = session_dir(name)
        import run_thermal_analysis

        return {"job": jobs.run(f"Termografía de {name}", lambda: run_thermal_analysis.main(["--session", str(sd)]))}

    @app.post("/api/sessions/{name}/process", dependencies=[Depends(auth)])
    def process(name: str):
        sd = session_dir(name)
        import make_report

        return {"job": jobs.run(f"Procesar {name}", lambda: make_report.process(sd, clean=False))}

    @app.post("/api/sessions/{name}/publish", dependencies=[Depends(auth)])
    def publish(name: str):
        sd = session_dir(name)
        import export_dashboard

        return {"job": jobs.run(f"Publicar {name}", lambda: export_dashboard.main(["--session", str(sd)]))}

    @app.get("/api/jobs/{jid}", dependencies=[Depends(auth)])
    def job(jid: str):
        if jid not in jobs.jobs:
            raise HTTPException(404, "Trabajo no encontrado")
        return jobs.jobs[jid]

    return app
