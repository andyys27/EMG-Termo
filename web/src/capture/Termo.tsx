import { useCallback, useEffect, useState } from "react";
import { toMoment } from "./protocol";
import { api, waitJob, type Capture, type Job, type Roi, type SessionItem } from "./agent";

export default function Termo({ sessions, act }: { sessions: SessionItem[]; act: (fn: () => Promise<unknown>) => void }) {
  const [sel, setSel] = useState(sessions[0]?.name ?? "");
  const [caps, setCaps] = useState<Capture[]>([]);
  const [moments, setMoments] = useState<string[]>([]);
  const [rois, setRois] = useState<Roi[]>([]);
  const [job, setJob] = useState<Job | null>(null);
  const [bust, setBust] = useState(0);
  const [drag, setDrag] = useState(false);

  const load = useCallback(async () => {
    if (!sel) return;
    const t = await api.thermal(sel);
    setCaps(t.captures);
    setMoments(t.moments);
  }, [sel]);
  useEffect(() => { load().catch(() => setCaps([])); }, [load]);
  useEffect(() => { api.rois().then((r) => setRois(r.views.ANT?.rois ?? [])).catch(() => {}); }, []);
  useEffect(() => { if (!sel && sessions[0]) setSel(sessions[0].name); }, [sessions, sel]);

  const upload = (files: FileList | null) => {
    if (!files?.length) return;
    act(async () => { const r = await api.upload(sel, [...files]); setCaps(r.captures); });
  };
  const analyze = () => act(async () => {
    const { job } = await api.analyzeThermal(sel);
    const j = await waitJob(job, setJob);
    setBust(Date.now());
    await load();
    if (j.state === "error") throw new Error("El análisis térmico falló; revisa el registro");
  });
  const saveRois = () => act(async () => { await api.saveRois({ ANT: { rois } }); analyze(); });

  if (!sessions.length) return <div className="card"><p className="muted">Aún no hay sesiones grabadas en data/.</p></div>;
  return (
    <div className="grid-capture">
      <div className="card">
        <div className="row-between">
          <label className="inline">Sesión
            <select className="btn" value={sel} onChange={(e) => setSel(e.target.value)}>
              {sessions.map((s) => <option key={s.name} value={s.name}>{s.name}</option>)}
            </select>
          </label>
          <button className="btn primary" onClick={analyze} disabled={!caps.length || job?.state === "running"}>
            {job?.state === "running" ? "Analizando…" : "Analizar termografía"}
          </button>
        </div>
        <label className={`dropzone ${drag ? "over" : ""}`}
          onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
          onDrop={(e) => { e.preventDefault(); setDrag(false); upload(e.dataTransfer.files); }}>
          <input type="file" multiple accept=".csv,.jpg,.jpeg,.txt" onChange={(e) => upload(e.target.files)} hidden />
          <strong>Arrastra aquí la exportación de AnalyzIR</strong>
          <span className="muted small">Matrices .csv y sus .jpg (mismo nombre). Se guardan en {sel}/thermal/raw/ en esta computadora; no se suben a internet.</span>
        </label>
        {job && job.state !== "running" && <details className="table-toggle"><summary>Registro del análisis ({job.state === "done" ? "terminado" : "con error"})</summary><pre className="log">{job.log}</pre></details>}
      </div>

      <div className="card">
        <h3>Capturas ({caps.length})</h3>
        <p className="subtitle">Asigna a cada matriz su momento (los de la plantilla de la sesión o uno propio). La hora se toma de la marca THERMAL_&lt;momento&gt; de events.csv.</p>
        <div className="caps">
          {caps.map((c) => (
            <figure key={c.stem} className="cap">
              {c.has_preview ? <img src={api.previewUrl(sel, c.stem, bust)} alt={`Vista previa de ${c.stem}`} loading="lazy" />
                : <div className="cap-empty muted small">Sin vista previa: pulsa «Analizar termografía»</div>}
              <figcaption>
                <span className="mono small">{c.stem}</span>
                <select className="btn" value={c.moment} aria-label={`Momento de ${c.stem}`}
                  onChange={(e) => {
                    const v = e.target.value === "__otro" ? toMoment(prompt("Nombre del momento (letras, números y _)") ?? "") : e.target.value;
                    if (e.target.value === "__otro" && !v) return;
                    act(async () => setCaps((await api.assign(sel, c.stem, v, c.view || "ANT", c.note)).captures));
                  }}>
                  <option value="">Sin asignar</option>
                  {[...new Set([...moments, ...(c.moment ? [c.moment] : [])])].map((m) => <option key={m} value={m}>{m}</option>)}
                  <option value="__otro">Otro…</option>
                </select>
              </figcaption>
            </figure>
          ))}
        </div>
      </div>

      <div className="card">
        <h3>Regiones de interés (vista anterior)</h3>
        <p className="subtitle">Rectángulos en píxeles de la matriz 384 × 288, sobre la captura de referencia. Se alinean solos en las demás capturas.</p>
        <table className="data">
          <thead><tr><th>ROI</th><th className="num">x</th><th className="num">y</th><th className="num">ancho</th><th className="num">alto</th></tr></thead>
          <tbody>
            {rois.filter((r) => r.type === "rect").map((r, i) => (
              <tr key={r.name}><td>{r.name}</td>
                {(["x", "y", "w", "h"] as const).map((k) => (
                  <td key={k} className="num"><input className="num-input" type="number" min={0} max={400} value={r[k] ?? 0}
                    onChange={(e) => setRois(rois.map((q, j) => (j === i ? { ...q, [k]: Math.round(Number(e.target.value)) } : q)))} /></td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <button className="btn" onClick={saveRois} style={{ marginTop: 12 }}>Guardar ROI y volver a analizar</button>
      </div>
    </div>
  );
}
