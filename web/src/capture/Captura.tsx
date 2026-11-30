import { useCallback, useEffect, useState } from "react";
import { api, AgentError, agentToken, agentUrl, detectAgent, forgetToken, saveAgent, type SessionItem, type Status } from "./agent";
import Registro from "./Registro";
import Termo from "./Termo";
import Procesar from "./Procesar";
import Protocolos from "./Protocolos";

type Tab = "registro" | "termografia" | "procesar" | "protocolos";
type Gate = "checking" | "absent" | "token" | "ready";

export default function Captura() {
  const [gate, setGate] = useState<Gate>("checking");
  const [tab, setTab] = useState<Tab>("registro");
  const [st, setSt] = useState<Status | null>(null);
  const [sessions, setSessions] = useState<SessionItem[]>([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [url, setUrl] = useState(agentUrl());
  const [token, setToken] = useState("");

  const check = useCallback(async () => {
    setGate("checking");
    if (!(await detectAgent())) return setGate("absent");
    if (!agentToken()) return setGate("token");
    try { await api.auth(); setGate("ready"); } catch { forgetToken(); setGate("token"); }
  }, []);
  useEffect(() => { check(); }, [check]);

  const refreshSessions = useCallback(() => { api.sessions().then(setSessions).catch(() => {}); }, []);
  useEffect(() => {
    if (gate !== "ready") return;
    refreshSessions();
    let alive = true;
    const tick = async () => {
      try { const s = await api.status(); if (alive) setSt(s); } catch (e) { if (alive && e instanceof AgentError && e.status === 0) setGate("absent"); }
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => { alive = false; clearInterval(id); };
  }, [gate, refreshSessions]);

  const act = useCallback((fn: () => Promise<unknown>) => {
    setBusy(true); setErr("");
    fn().then(async () => { setSt(await api.status()); refreshSessions(); })
      .catch((e: Error) => setErr(e.message))
      .finally(() => setBusy(false));
  }, [refreshSessions]);

  return (
    <div>
      <div className="page-intro">
        <p className="label">Laboratorio</p>
        <h2>Captura <em className="hl">en vivo</em></h2>
        <p className="lead">Conecta el circuito, graba siguiendo una plantilla de protocolo o en modo libre, sube los termogramas y procesa la sesión. Todo pasa por el agente local de esta computadora: los datos de los participantes no salen de ella.</p>
      </div>

      {gate === "checking" && <p className="muted">Buscando el agente local…</p>}

      {gate === "absent" && (
        <div className="card">
          <h3>No se encontró el agente local</h3>
          <p className="subtitle">Esta parte solo funciona en la computadora conectada al circuito. Arranca el agente en una terminal y vuelve a intentar:</p>
          <pre className="log">{`pip install -e ".[agent]"          # una sola vez
python -m emgthermo.agent --origin ${location.origin}`}</pre>
          <p className="small muted">Usa Chrome o Edge: Safari no permite que una página web hable con programas locales. El agente escucha solo en 127.0.0.1.</p>
          <div className="form-row">
            <label>Dirección del agente<input value={url} onChange={(e) => setUrl(e.target.value)} /></label>
          </div>
          <button className="btn primary" onClick={() => { saveAgent(url, agentToken()); check(); }}>Reintentar</button>
        </div>
      )}

      {gate === "token" && (
        <div className="card">
          <h3>Vincular con el agente</h3>
          <p className="subtitle">Copia el token que imprimió el agente al arrancar. Se guarda en este navegador.</p>
          <div className="form-row">
            <label>Token<input value={token} onChange={(e) => setToken(e.target.value)} autoComplete="off" spellCheck={false} /></label>
          </div>
          <button className="btn primary" onClick={async () => {
            saveAgent(url, token);
            try { await api.auth(); setGate("ready"); setErr(""); } catch { forgetToken(); setErr("Token incorrecto"); }
          }}>Vincular</button>
          {err && <p className="error-text">{err}</p>}
        </div>
      )}

      {gate === "ready" && st && (
        <>
          <div className="tabs-row">
            <div className="seg" role="tablist" aria-label="Secciones de captura">
              {([["registro", "Registro"], ["termografia", "Termografía"], ["procesar", "Procesar"], ["protocolos", "Protocolos"]] as [Tab, string][]).map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} aria-pressed={tab === k} onClick={() => setTab(k)}>{l}</button>
              ))}
            </div>
            <span className="chip"><span className="live" aria-hidden="true" />Agente conectado{busy ? " · trabajando…" : ""}</span>
          </div>
          {err && <p className="error-text" role="alert">{err}</p>}
          {tab === "registro" && <Registro st={st} act={act} />}
          {tab === "termografia" && <Termo sessions={sessions} act={act} />}
          {tab === "procesar" && <Procesar sessions={sessions} act={act} refresh={refreshSessions} />}
          {tab === "protocolos" && <Protocolos act={act} />}
        </>
      )}
    </div>
  );
}
