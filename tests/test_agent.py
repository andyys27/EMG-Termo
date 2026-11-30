"""Agente local: autenticación, CORS y una captura completa contra el nodo simulado."""
import time
from pathlib import Path

import pandas as pd
import pytest

fastapi = pytest.importorskip("fastapi")
from fastapi.testclient import TestClient  # noqa: E402

from emgthermo.agent.server import create_app  # noqa: E402

REPO = Path(__file__).resolve().parents[1]
TOKEN = "token-de-prueba-0123456789"
ORIGIN = "https://emg-termo.vercel.app"


@pytest.fixture
def client(tmp_path):
    app = create_app(REPO, tmp_path, TOKEN, ["http://localhost:5173", ORIGIN])
    with TestClient(app) as c:
        c.headers["X-Agent-Token"] = TOKEN
        yield c, tmp_path, app


def test_auth_and_cors(client):
    c, _, _ = client
    assert c.get("/api/health").status_code == 200
    assert c.get("/api/status", headers={"X-Agent-Token": "otro"}).status_code == 401
    pre = {"Origin": ORIGIN, "Access-Control-Request-Method": "POST",
           "Access-Control-Request-Headers": "x-agent-token", "Access-Control-Request-Private-Network": "true"}
    r = c.options("/api/start", headers=pre)
    assert r.status_code == 200 and r.headers["access-control-allow-origin"] == ORIGIN
    assert r.headers["access-control-allow-private-network"] == "true"
    r = c.options("/api/start", headers={**pre, "Origin": "https://pagina-ajena.example"})
    assert "access-control-allow-origin" not in r.headers


def test_capture_with_simulator(client):
    c, data, app = client
    r = c.post("/api/connect", json={"subject": "S99", "sim": True})
    assert r.status_code == 200, r.text
    # Vista previa: el nodo transmite y se ve la señal, pero no se escribe nada
    assert c.post("/api/preview/start").json()["previewing"] is True
    time.sleep(0.6)
    n_prev, _ = app.state.ctl.live.since(0)
    assert n_prev > 20
    assert c.post("/api/arm").status_code == 200  # ARM detiene la vista previa por su cuenta
    assert c.get("/api/status").json()["previewing"] is False
    c.post("/api/preview/start")
    assert c.post("/api/start").status_code == 200  # Iniciar grabación también
    assert c.get("/api/status").json()["previewing"] is False
    st = c.get("/api/status").json()
    assert st["phase"] == "recording"
    c.post("/api/event", json={"name": "THERMAL_T1"})
    assert c.post("/api/toggle", json={"stage": "REST"}).json()["open"].get("REST") is not None
    time.sleep(1.2)
    tap = app.state.ctl.live
    n, frames = tap.since(0)
    assert n > 50 and len(frames[0]["min"]) == 2
    c.post("/api/toggle", json={"stage": "MVC"})  # cierra REST y abre MVC
    assert c.post("/api/event", json={"name": "RM -rf"}).status_code == 400
    fin = c.post("/api/finish").json()
    assert fin["phase"] == "idle" and fin["finished"]["recorded"]
    folder = data / fin["finished"]["session"]
    ev = pd.read_csv(folder / "events.csv")["event"].tolist()
    for e in ("EMG_START", "THERMAL_T1", "REST_START", "REST_END", "MVC_START", "MVC_END", "EMG_STOP"):
        assert e in ev, e
    assert len(pd.read_csv(folder / "emg_raw.csv")) > 1000
    assert (folder / "session.json").exists()
    sessions = c.get("/api/sessions").json()
    assert sessions[0]["name"] == folder.name


def test_thermal_upload_validation(client):
    c, data, _ = client
    folder = data / "S98_20260101_000000"
    (folder / "thermal" / "raw").mkdir(parents=True)
    (folder / "emg_raw.csv").write_text("t_us,ch1,ch2,flags,seq\n")
    bad = c.post(f"/api/sessions/{folder.name}/thermal", files={"files": ("x.exe", b"MZ")})
    assert bad.status_code == 400
    ok = c.post(f"/api/sessions/{folder.name}/thermal", files={"files": ("nota.txt", b"hola")})
    assert ok.status_code == 200 and ok.json()["saved"] == ["nota.txt"]
    assert c.get("/api/sessions/../etc/thermal").status_code == 404


def test_session_meta(client):
    import json

    c, data, _ = client
    folder = data / "S97_20260101_000000"
    (folder / "thermal").mkdir(parents=True)
    (folder / "emg_raw.csv").write_text("t_us,ch1,ch2,flags,seq\n")
    (folder / "session.json").write_text(json.dumps({"subject": "S97"}))
    (folder / "thermal" / "index.csv").write_text("file,jpg,moment,view,t_pc_s,emissivity,t_ambient_c,t_reflected_c,distance_m,humidity_pct,note\nraw/a.csv,,T1,ANT,,,,,,,\n")
    body = {"participant": {"sex": "Mujer", "age": 21, "evaluated_leg": "Izquierda", "injury": ""},
            "conditions": {"room_temp_c": 22.5, "humidity_pct": 48, "camera_distance_m": 1.43, "emissivity": 0.98}}
    r = c.put(f"/api/sessions/{folder.name}/meta", json=body)
    assert r.status_code == 200, r.text
    saved = json.loads((folder / "session.json").read_text())
    assert saved["subject"] == "S97" and saved["participant"]["age"] == 21 and saved["participant"]["injury"] is None
    assert "22.5" in (folder / "thermal" / "index.csv").read_text()  # condiciones copiadas al índice térmico
    assert c.put(f"/api/sessions/{folder.name}/meta", json={"participant": {"age": 7}}).status_code == 400
    assert c.put(f"/api/sessions/{folder.name}/meta", json={"participant": {"sex": "<script>"}}).status_code == 400
    assert c.get(f"/api/sessions/{folder.name}/meta").json()["conditions"]["humidity_pct"] == 48
