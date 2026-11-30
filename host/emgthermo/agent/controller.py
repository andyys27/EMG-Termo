"""Estado de la captura que controla el agente: conexión al nodo, grabación, marcas y señal en vivo.

Reutiliza las mismas piezas que el lanzador por terminal (NodeControl, Session, Acquisition), así que la
carpeta de sesión que produce es idéntica (emg_raw.csv, frames.csv, events.csv, session.json) y todo el
análisis posterior funciona igual.
"""
from __future__ import annotations

import socket
import threading
import time
from collections import deque
from pathlib import Path

import numpy as np
import yaml

from ..core.acquisition import Acquisition
from ..core.node import NodeControl, NodeError
from ..core import protocols
from ..core.protocol import FrameError, decode_frame, flag_names
from ..core.session import Session
from ..hardware.circuit_model import CircuitModel

SINGLES = ["ELECTRODES_PLACED", "ACTIVITY_OBSERVED", "NOTE", "MARK"]


class AgentError(RuntimeError):
    """Error que se muestra tal cual al usuario en la página."""


def free_udp_port() -> int:
    s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    s.bind(("127.0.0.1", 0))
    port = s.getsockname()[1]
    s.close()
    return port


class LiveTap:
    """Escucha la copia de las tramas (mirror del Recorder) y resume cada trama para la página.

    Por trama (10 ms) y canal: mínimo, máximo y RMS en mV respecto a una línea base móvil (~1 s).
    Así la página dibuja la señal tipo osciloscopio con ~100 puntos/s por canal en lugar de 2000.
    """

    def __init__(self, cm: CircuitModel, keep_s: float = 12.0, host: str = "127.0.0.1", port: int | None = None):
        """Por defecto escucha la copia local del Recorder (mirror). Para la vista previa sin grabar
        escucha directamente el puerto UDP al que transmite el nodo (host="", port=udp_port)."""
        self.cm = cm
        self.host = host
        self.port = port or free_udp_port()
        self.buf: deque = deque(maxlen=int(keep_s * 100))
        self.n = 0  # Contador total de tramas (índice para que cada cliente pida solo lo nuevo)
        self.flags_seen = 0
        self._base: np.ndarray | None = None
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None
        self._lock = threading.Lock()

    def start(self) -> None:
        self.sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        try:
            self.sock.bind((self.host, self.port))
        except OSError as e:
            self.sock.close()
            raise AgentError(f"No se pudo abrir el puerto UDP {self.port} ({e}); ¿otro programa lo usa?") from e
        self.sock.settimeout(0.2)
        self._thread = threading.Thread(target=self._run, daemon=True, name="live-tap")
        self._thread.start()

    def stop(self) -> None:
        self._stop.set()
        if self._thread:
            self._thread.join(timeout=1)
        try:
            self.sock.close()
        except OSError:
            pass

    def _run(self) -> None:
        uv = self.cm.uv_per_count
        while not self._stop.is_set():
            try:
                pkt = self.sock.recv(2048)
            except (socket.timeout, OSError):
                continue
            try:
                fr = decode_frame(pkt)
            except FrameError:
                continue
            c = fr.samples.astype(np.float64) / fr.os_factor  # (n, ch) cuentas de una conversión
            mean = c.mean(axis=0)
            self._base = mean if self._base is None else 0.99 * self._base + 0.01 * mean
            mv = (c - self._base) * uv / 1e3
            ac = c - mean
            item = {"seq": fr.seq, "flags": fr.flags,
                    "min": np.round(mv.min(axis=0), 4).tolist(), "max": np.round(mv.max(axis=0), 4).tolist(),
                    "rms": np.round(np.sqrt((ac ** 2).mean(axis=0)) * uv / 1e3, 4).tolist()}
            with self._lock:
                self.buf.append(item)
                self.n += 1
                self.flags_seen |= fr.flags

    def since(self, idx: int) -> tuple[int, list]:
        """Tramas nuevas desde el índice `idx` (como mucho las que siguen en el búfer)."""
        with self._lock:
            n = self.n
            new = min(n - idx, len(self.buf)) if idx < n else 0
            return n, list(self.buf)[-new:] if new > 0 else []


class Controller:
    def __init__(self, repo: Path, data_dir: Path):
        self.repo, self.data_dir = Path(repo), Path(data_dir)
        self.devices = yaml.safe_load((self.repo / "config" / "devices.yaml").read_text())
        self.library = protocols.default_library(self.repo)
        self.template: dict | None = None  # Plantilla de la sesión abierta
        self.lock = threading.RLock()
        self.session: Session | None = None
        self.node: NodeControl | None = None
        self.hello: dict | None = None
        self.acq: Acquisition | None = None
        self.sim = None
        self.live: LiveTap | None = None
        self.previewing = False  # Nodo transmitiendo sin grabar (solo para ver la señal)
        self.open: dict[str, float] = {}  # etapa abierta → hora de inicio
        self.finished: dict | None = None  # Resumen de la última sesión cerrada
        self._node_status: dict = {}
        self._node_status_t = 0.0

    # --- estado ------------------------------------------------------------------------------------
    @property
    def phase(self) -> str:
        if self.acq and self.acq.running:
            return "recording"
        if self.session:
            return "connected"
        return "idle"

    def status(self) -> dict:
        with self.lock:
            s = self.session
            out = {"phase": self.phase, "finished": self.finished}
            if not s:
                return out
            now = time.time()
            out.update(previewing=self.previewing, session=s.folder.name, subject=s.subject, elapsed_s=round(now - s.t0_pc_us / 1e6, 1),
                       device=self.hello, simulated=bool(self.sim), open={k: round(now - v, 1) for k, v in self.open.items()},
                       events=[{"t_s": round(t - s.t0_pc_us / 1e6, 2), "event": e, "detail": d} for t, e, d in s.events[-60:]],
                       armed=bool(s.meta.get("arm_history")), protocol=self.template)
            if self.acq and self.acq.running:
                r = self.acq.recording()
                out["recording"] = {k: r.get(k) for k in ("frames", "lost_frames", "loss_pct", "max_gap_ms", "bad_frames")}
                out["recording"]["flags"] = flag_names(self.live.flags_seen) if self.live else []
                if now - self._node_status_t > 3:  # STATUS por TCP a lo más cada 3 s
                    self._node_status_t = now
                    try:
                        self._node_status = self.node.status()
                    except NodeError:
                        pass
                out["node"] = {k: self._node_status.get(k) for k in ("rssi", "overruns", "send_errors")}
            return out

    # --- acciones ------------------------------------------------------------------------------------
    def connect(self, subject: str, host: str | None = None, port: int = 5006, sim: bool = False,
                protocol: str = protocols.FREE_ID) -> dict:
        with self.lock:
            if self.session:
                raise AgentError("Ya hay una sesión abierta: termínala antes de conectar otra")
            try:
                template = self.library.get(protocol)
            except protocols.ProtocolError as e:
                raise AgentError(str(e)) from e
            if sim:
                from ..tools.simulate_device import SimNode

                self.sim = SimNode("127.0.0.1", 0).start_background()
                host, port = "127.0.0.1", self.sim.port
            if not host:
                raise AgentError("Falta la IP del nodo (o usa el simulador)")
            try:
                session = Session.create(self.data_dir, subject)
            except (ValueError, FileExistsError) as e:
                self._close_sim()
                raise AgentError(str(e)) from e
            session.event("PREP_START", "agente", quiet=True)
            try:
                node = NodeControl(host, port)
                hello = node.hello()
            except NodeError as e:
                session.event("NOTE", f"conexión fallida: {e}", quiet=True)
                session.close()
                self._close_sim()
                raise AgentError(str(e)) from e
            session.event("SYSTEM_CONNECTED", f"{hello.get('fw')} {hello.get('ver')}", quiet=True)
            session.meta.update(device_info=hello, host=host, protocol_version=hello.get("proto"),
                                fs_hz=hello.get("fs_hz"), os_factor=hello.get("os"), n_ch=hello.get("n_ch"),
                                simulated=sim, launcher="agent", protocol_template=template)
            self.session, self.node, self.hello, self.finished = session, node, hello, None
            self.template = template
            return self.status()

    def preview_start(self) -> dict:
        """Pide al nodo que transmita y muestra la señal sin escribir ningún archivo ni marca."""
        with self.lock:
            self._need("connected")
            if self.previewing:
                return self.status()
            port = self.devices["node"].get("udp_port", 5005)
            tap = LiveTap(CircuitModel.from_devices(self.devices, self.hello.get("os")), host="", port=port)
            tap.start()
            try:
                self.node.start(port)
            except Exception as e:
                tap.stop()
                raise AgentError(f"No se pudo iniciar la vista previa: {e}") from e
            self.live, self.previewing = tap, True
            return self.status()

    def preview_stop(self) -> dict:
        with self.lock:
            self._stop_preview()
            return self.status()

    def _stop_preview(self) -> None:
        if not self.previewing:
            return
        self.previewing = False
        try:
            self.node.stop()
        except NodeError:
            pass
        if self.live:
            self.live.stop()
        self.live = None
        time.sleep(0.2)  # Que lleguen las últimas tramas antes de reutilizar el puerto

    def arm(self) -> dict:
        with self.lock:
            self._need("connected")
            self._stop_preview()  # El firmware no permite ARM mientras transmite
            res = self.node.arm()
            os_f = self.hello.get("os", 8)
            means = [m / os_f for m in res["mean"]]
            self.session.event("ARM", "mean_raw=" + "/".join(f"{m:.0f}" for m in means), quiet=True)
            self.session.meta.setdefault("arm_history", []).append(res)
            warn = [f"ch{c + 1}: offset {m:.0f} cuentas, lejos de ~2000 (1.65 V)" for c, m in enumerate(means)
                    if not 1000 <= m <= 3100]
            return {"means": means, "warnings": warn}

    def start(self) -> dict:
        with self.lock:
            self._need("connected")
            if self.acq:
                raise AgentError("Esta sesión ya grabó; termínala y abre otra")
            self._stop_preview()
            cm = CircuitModel.from_devices(self.devices, self.hello.get("os"))
            self.live = LiveTap(cm)
            self.live.start()
            self.acq = Acquisition(self.node, self.hello, self.session.raw_path, self.session.frames_path,
                                   udp_port=self.devices["node"].get("udp_port", 5005), mirror_port=self.live.port)
            self.session.event("CLOCK_SYNC_START", quiet=True)
            try:
                self.acq.start()
            except Exception as e:
                self.live.stop()
                self.acq, self.live = None, None
                raise AgentError(f"No se pudo iniciar: {e}") from e
            self.session.event("EMG_START", f"t_us={self.acq.start_reply.get('t_us')}", quiet=True)
            return self.status()

    def event(self, name: str, detail: str = "") -> dict:
        with self.lock:
            self._need("connected", "recording")
            if name.startswith("THERMAL_"):
                try:
                    protocols.check_moment(name[len("THERMAL_"):])
                except protocols.ProtocolError as e:
                    raise AgentError(str(e)) from e
            elif name not in SINGLES:
                raise AgentError(f"Evento no permitido: {name}")
            self.session.event(name, detail[:200], quiet=True)
            return self.status()

    def toggle(self, stage: str) -> dict:
        with self.lock:
            self._need("recording")
            try:  # El protocolo guía, no restringe: se admite cualquier etapa con nombre válido
                stage = protocols.check_event(stage)
            except protocols.ProtocolError as e:
                raise AgentError(str(e)) from e
            if stage in self.open:
                self.open.pop(stage)
                self.session.event(f"{stage}_END", quiet=True)
            else:
                for other in list(self.open):  # Una etapa a la vez: cerrar la anterior
                    self.open.pop(other)
                    self.session.event(f"{other}_END", "cerrada al abrir otra", quiet=True)
                self.open[stage] = time.time()
                self.session.event(f"{stage}_START", quiet=True)
            return self.status()

    def finish(self, run_qc: bool = True) -> dict:
        """Detiene la grabación (si la hay), guarda session.json y corre el QC."""
        with self.lock:
            self._need("connected", "recording")
            s = self.session
            self._stop_preview()
            for name in list(self.open):
                s.event(f"{name}_END", "cerrada al terminar", quiet=True)
            self.open.clear()
            if self.acq and self.acq.running:
                self.acq.stop()
                s.event("EMG_STOP", quiet=True)
            if self.acq:
                s.meta.update(clock=self.acq.clock(), stop_stats=self.acq.stop_stats,
                              start=self.acq.start_reply, recording=self.acq.recording())
            s.close()
            if self.live:
                self.live.stop()
            if self.node:
                self.node.close()
            self._close_sim()
            qc = None
            if run_qc and self.acq:
                try:
                    from ..validation.qc import qc_path

                    qc = qc_path(s.folder, verbose=False).get("verdict")
                except Exception as e:  # noqa: BLE001  El QC nunca impide guardar la sesión
                    qc = f"QC falló: {e}"
            self.finished = {"session": s.folder.name, "recorded": bool(self.acq),
                             "recording": s.meta.get("recording"), "qc": qc}
            self.session = self.node = self.hello = self.acq = self.live = self.template = None
            return self.status()

    def shutdown(self) -> None:
        try:
            if self.session:
                self.finish(run_qc=False)
        except Exception:  # noqa: BLE001
            pass

    # --- auxiliares ------------------------------------------------------------------------------------
    def _need(self, *phases: str) -> None:
        if self.phase not in phases:
            msg = {"idle": "Primero conecta el nodo", "connected": "Primero inicia la grabación",
                   "recording": "Detén la grabación primero"}
            raise AgentError(msg.get(self.phase, f"No disponible en el estado {self.phase}"))

    def _close_sim(self) -> None:
        if self.sim:
            try:
                self.sim.close()
            except Exception:  # noqa: BLE001
                pass
            self.sim = None
