import { useState } from "react";
import { api, waitJob, type Job, type SessionItem } from "./agent";
import MetaForm from "./MetaForm";

export default function Procesar({ sessions, act, refresh }: { sessions: SessionItem[]; act: (fn: () => Promise<unknown>) => void; refresh: () => void }) {
  const [sel, setSel] = useState(sessions[0]?.name ?? "");
  const [job, setJob] = useState<Job | null>(null);
  const run = (fn: (s: string) => Promise<{ job: string }>) => act(async () => {
    const { job } = await fn(sel);
    const j = await waitJob(job, setJob);
    refresh();
    if (j.state === "error") throw new Error(`${j.label}: falló; revisa el registro`);
  });
  const s = sessions.find((x) => x.name === sel);
  if (!sessions.length) return <div className="card"><p className="muted">Aún no hay sesiones grabadas en data/.</p></div>;
  return (
    <div className="grid-capture">
      <div className="card">
        <label className="inline">Sesión
          <select className="btn" value={sel} onChange={(e) => setSel(e.target.value)}>
            {sessions.map((x) => <option key={x.name} value={x.name}>{x.name}</option>)}
          </select>
        </label>
        {s && <p className="small muted">QC: {s.qc ?? "sin correr"} · termogramas: {s.thermal_files} · {s.processed ? "procesada" : "sin procesar"}</p>}
        <ol className="flow">
          <li><strong>Procesar</strong><span className="muted"> QC, pipeline EMG, termografía, integración, figuras e informe unido (make_report.py).</span>
            <button className="btn primary" disabled={job?.state === "running"} onClick={() => run(api.process)}>Procesar sesión</button></li>
          <li><strong>Publicar</strong><span className="muted"> Exporta los resultados agregados a web/public/data/ (sin señales crudas ni imágenes). Luego haz <code>git push</code> para que Vercel los muestre.</span>
            <button className="btn" disabled={!s?.processed || job?.state === "running"} onClick={() => run(api.publish)}>Exportar para el sitio</button></li>
        </ol>
        {job && (
          <div>
            <p className="small">{job.label}: <strong>{job.state === "running" ? "en curso…" : job.state === "done" ? "terminado" : "con error"}</strong></p>
            {job.log && <pre className="log">{job.log}</pre>}
          </div>
        )}
      </div>
      {sel && <MetaForm session={sel} act={act} />}
    </div>
  );
}
