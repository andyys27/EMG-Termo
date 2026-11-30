import { useEffect, useMemo, useState } from "react";
import { api, type Status, type Template } from "./agent";
import LiveScope from "./LiveScope";
import MetaForm from "./MetaForm";
import { buildSteps, progress, toEvent, toMoment } from "./protocol";

const fmtT = (s = 0) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export default function Registro({ st, act }: { st: Status; act: (fn: () => Promise<unknown>) => void }) {
  const [subject, setSubject] = useState("S02");
  const [host, setHost] = useState(localStorage.getItem("node_host") || "");
  const [sim, setSim] = useState(false);
  const [templates, setTemplates] = useState<Template[]>([]);
  const [proto, setProto] = useState(localStorage.getItem("protocol_id") || "libre");
  const [newStage, setNewStage] = useState("");
  const [newMoment, setNewMoment] = useState("");
  useEffect(() => { if (st.phase === "idle") api.protocols().then(setTemplates).catch(() => {}); }, [st.phase]);
  const tpl = st.protocol;
  const steps = useMemo(() => buildSteps(tpl), [tpl]);
  const prog = progress(steps, st.events ?? []);
  const next = prog.find((p) => p.state !== "done");
  const recording = st.phase === "recording";
  const previewing = !!st.previewing;

  const doNext = () => {
    if (!next) return;
    if (next.step.kind === "thermal") act(() => api.event(next.step.event));
    else act(() => api.toggle(next.step.event));
  };

  if (st.phase === "idle") {
    return (
      <div className="card">
        <h3>Nueva sesión</h3>
        <p className="subtitle">Crea la carpeta data/&lt;sujeto&gt;_&lt;fecha&gt;/ y se conecta al nodo por Wi-Fi.</p>
        {st.finished && (
          <p className="callout">Sesión {st.finished.session} guardada · QC: <strong>{st.finished.qc ?? "—"}</strong>
            {st.finished.recording && <> · pérdida {st.finished.recording.loss_pct?.toFixed(2)} %</>}. Sube sus termogramas en la pestaña Termografía.</p>
        )}
        <div className="form-row">
          <label>Sujeto<input value={subject} onChange={(e) => setSubject(e.target.value.toUpperCase())} maxLength={20} pattern="[A-Za-z0-9_-]+" /></label>
          <label>IP del nodo<input value={host} onChange={(e) => setHost(e.target.value)} placeholder="192.168.x.x" disabled={sim} /></label>
          <label>Protocolo
            <select value={proto} onChange={(e) => setProto(e.target.value)}>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
          </label>
          <label className="check"><input type="checkbox" checked={sim} onChange={(e) => setSim(e.target.checked)} /> Nodo simulado (prueba sin hardware)</label>
        </div>
        {templates.find((t) => t.id === proto)?.description && <p className="small muted">{templates.find((t) => t.id === proto)!.description}</p>}
        <button className="btn primary" onClick={() => {
          localStorage.setItem("node_host", host); localStorage.setItem("protocol_id", proto);
          act(() => api.connect(subject, host, sim, proto));
        }}>Conectar</button>
      </div>
    );
  }

  return (
    <div className="grid-capture">
      <div className="card">
        <div className="row-between">
          <div>
            <h3>{st.session}{st.simulated && <span className="chip small-chip">simulado</span>}</h3>
            <p className="subtitle">
              {st.device?.fw} {st.device?.ver} · {st.device?.fs_hz} Hz · {recording ? <>grabando <strong className="mono">{fmtT(st.elapsed_s)}</strong></>
              : previewing ? "vista previa: la señal no se guarda" : "conectado, sin grabar"}
            </p>
          </div>
          <div className="btn-row">
            {!recording && (previewing
              ? <button className="btn on" onClick={() => act(api.previewStop)}>Ocultar señal</button>
              : <button className="btn" onClick={() => act(api.previewStart)}>Ver señal (sin grabar)</button>)}
            {!recording && <button className="btn" onClick={() => act(api.arm)}>{st.armed ? "Medir offset de nuevo" : "Medir offset (ARM)"}</button>}
            {!recording && <button className="btn primary" onClick={() => act(api.start)}>Iniciar grabación</button>}
            <button className="btn danger" onClick={() => { if (confirm(recording ? "¿Detener la grabación y cerrar la sesión?" : "¿Cerrar la sesión sin grabar?")) act(api.finish); }}>
              {recording ? "Detener y guardar" : "Cerrar sesión"}
            </button>
          </div>
        </div>
        <LiveScope active={recording || previewing} />
        {previewing && <p className="small muted">Vista previa para revisar electrodos y ganancia antes de grabar. «Medir offset» e «Iniciar grabación» la detienen solos.</p>}
        {st.recording && (
          <div className="stats-row">
            <span>Tramas <strong>{st.recording.frames}</strong></span>
            <span>Pérdida <strong className={st.recording.loss_pct > 1 ? "warn-text" : ""}>{st.recording.loss_pct.toFixed(2)} %</strong></span>
            <span>Hueco máx. <strong className={st.recording.max_gap_ms > 20 ? "warn-text" : ""}>{st.recording.max_gap_ms.toFixed(0)} ms</strong></span>
            {st.node?.rssi != null && <span>RSSI <strong>{st.node.rssi} dBm</strong></span>}
            {st.recording.flags.length > 0 && <span className="warn-text">Banderas: {st.recording.flags.join(", ")}</span>}
          </div>
        )}
      </div>

      <div className="card">
        <h3>Protocolo{tpl && <span className="muted small"> · {tpl.name}</span>}</h3>
        <p className="subtitle">{steps.length
          ? "Sigue los pasos en orden; cada clic registra la marca con la hora de esta computadora. Puedes salirte del guion con las marcas libres."
          : "Captura libre: crea las etapas y los termogramas con las marcas libres conforme ocurran."}</p>
        {recording && next && (
          <button className="btn primary big" onClick={doNext}>
            {next.step.kind === "thermal" ? `Marcar ${next.step.label}` : next.state === "active" ? `Terminar ${next.step.label}` : `Iniciar ${next.step.label}`}
            {next.step.kind === "stage" && next.state === "active" && st.open?.[next.step.event] != null &&
              <span className="mono"> · {fmtT(st.open[next.step.event])} {next.step.duration_s ? ` / ${fmtT(next.step.duration_s)}` : ""}</span>}
          </button>
        )}
        {recording && !next && steps.length > 0 && <p className="callout">Protocolo completo. Detén la grabación para guardar.</p>}
        {!recording && <p className="muted small">Los pasos se activan al iniciar la grabación.</p>}
        <ol className="steps">
          {prog.map((p, i) => (
            <li key={i} className={`step ${p.state} ${p === next ? "next" : ""}`}>
              <span className="step-dot" aria-hidden="true">{p.state === "done" ? "✓" : p.state === "active" ? "●" : ""}</span>
              <span>{p.step.label}</span>
              {p.step.kind === "stage" && <span className="muted mono small">{p.step.duration_s} s</span>}
            </li>
          ))}
        </ol>
        <details className="table-toggle" open={steps.length === 0}>
          <summary>Marcas libres</summary>
          <p className="small muted">Una etapa abierta se cierra sola al abrir otra. Los nombres se guardan en MAYÚSCULAS en events.csv.</p>
          <div className="btn-grid">
            {[...new Map([...(tpl?.stages ?? []).map((x) => [x.event, x.label] as const),
              ...[...Object.keys(st.open ?? {}), ...(st.events ?? []).filter((e) => e.event.endsWith("_START")).map((e) => e.event.slice(0, -6))]
                .filter((k) => !tpl?.stages.some((x) => x.event === k) && !["EMG", "PREP", "CLOCK_SYNC"].includes(k)).map((k) => [k, k] as const)]).entries()]
              .map(([ev, label]) => (
                <button key={ev} className={`btn ${st.open?.[ev] != null ? "on" : ""}`} disabled={!recording} onClick={() => act(() => api.toggle(ev))}>
                  {st.open?.[ev] != null ? "■ " : "▶ "}{label}
                </button>
              ))}
            {(tpl?.thermal ?? []).map((m) => (
              <button key={m.name} className="btn" title={m.when} onClick={() => act(() => api.event(`THERMAL_${m.name}`))}>📷 {m.name}</button>
            ))}
            <button className="btn" onClick={() => act(() => api.event("MARK"))}>Marca</button>
            <button className="btn" onClick={() => act(() => api.event("ELECTRODES_PLACED"))}>Electrodos colocados</button>
            <button className="btn" onClick={() => { const n = prompt("Nota para events.csv"); if (n) act(() => api.event("NOTE", n)); }}>Nota…</button>
          </div>
          <div className="form-row">
            <label>Nueva etapa
              <input value={newStage} onChange={(e) => setNewStage(e.target.value)} placeholder="p. ej. Carrera 1" maxLength={30} disabled={!recording} />
            </label>
            <button className="btn" disabled={!recording || !toEvent(newStage)} onClick={() => { act(() => api.toggle(toEvent(newStage))); setNewStage(""); }}>
              Iniciar {toEvent(newStage) || "etapa"}
            </button>
            <label>Termograma
              <input value={newMoment} onChange={(e) => setNewMoment(e.target.value)} placeholder="p. ej. PRE" maxLength={12} />
            </label>
            <button className="btn" disabled={!toMoment(newMoment)} onClick={() => { act(() => api.event(`THERMAL_${toMoment(newMoment)}`)); setNewMoment(""); }}>
              Marcar {toMoment(newMoment) || "toma"}
            </button>
          </div>
        </details>
      </div>

      {st.session && <MetaForm session={st.session} act={act} />}

      <div className="card">
        <h3>Eventos</h3>
        <div className="events">
          {[...(st.events ?? [])].reverse().map((e, i) => (
            <div key={i} className="event-row"><span className="mono muted">{e.t_s.toFixed(1)} s</span><span>{e.event}</span><span className="muted small">{e.detail}</span></div>
          ))}
        </div>
      </div>
    </div>
  );
}
