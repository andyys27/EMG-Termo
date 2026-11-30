import { useEffect, useState } from "react";
import { api, type Role, type Template } from "./agent";
import { buildSteps, ROLE_LABEL, toEvent, toMoment } from "./protocol";

const blank = (): Template => ({ id: "", name: "", description: "", builtin: false, stages: [], thermal: [] });
const slug = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);

/** Plantillas de protocolo: ver las integradas, duplicarlas y crear o editar las propias. */
export default function Protocolos({ act }: { act: (fn: () => Promise<unknown>) => void }) {
  const [list, setList] = useState<Template[]>([]);
  const [edit, setEdit] = useState<Template | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [err, setErr] = useState("");
  const load = () => api.protocols().then(setList).catch(() => {});
  useEffect(() => { load(); }, []);

  const open = (t: Template, copy: boolean) => {
    setErr("");
    setIsNew(copy);
    setEdit(copy ? { ...structuredClone(t), id: t.id === "libre" ? "" : `${t.id}_copia`, name: t.id === "libre" ? "" : `${t.name} (copia)`, builtin: false } : structuredClone(t));
  };
  const save = () => {
    if (!edit) return;
    const t = { ...edit, id: edit.id || slug(edit.name) };
    setErr("");
    act(() => api.saveProtocol(t).then(() => { setEdit(null); load(); }).catch((e: Error) => { setErr(e.message); throw e; }));
  };
  const set = (patch: Partial<Template>) => setEdit((e) => (e ? { ...e, ...patch } : e));
  const stageEvents = [...new Set(edit?.stages.map((s) => s.event) ?? [])];

  return (
    <div className="grid-capture">
      <div className="card">
        <h3>Plantillas</h3>
        <p className="subtitle">El protocolo solo guía la captura: siempre puedes agregar etapas o termogramas fuera del guion. Cada sesión guarda la plantilla con la que se grabó.</p>
        <ul className="tpl-list">
          {list.map((t) => (
            <li key={t.id}>
              <div>
                <strong>{t.name}</strong>{t.builtin && <span className="chip small-chip">integrada</span>}
                <p className="small muted">{t.description || `${t.stages.length} etapas · ${t.thermal.length} termogramas`}</p>
              </div>
              <div className="btn-row">
                {!t.builtin && <button className="btn" onClick={() => open(t, false)}>Editar</button>}
                <button className="btn" onClick={() => open(t, true)}>{t.id === "libre" ? "Crear desde cero" : "Duplicar"}</button>
                {!t.builtin && <button className="btn danger" onClick={() => {
                  if (confirm(`¿Borrar la plantilla «${t.name}»? Las sesiones ya grabadas conservan su copia.`)) act(() => api.deleteProtocol(t.id).then(load));
                }}>Borrar</button>}
              </div>
            </li>
          ))}
        </ul>
        <button className="btn primary" onClick={() => { setIsNew(true); setEdit(blank()); setErr(""); }}>Nueva plantilla</button>
      </div>

      {edit && (
        <div className="card">
          <h3>{isNew ? "Nueva plantilla" : `Editar ${edit.name}`}</h3>
          <div className="form-row">
            <label>Nombre<input value={edit.name} maxLength={80} onChange={(e) => set({ name: e.target.value, ...(isNew ? { id: slug(e.target.value) } : {}) })} /></label>
            <label>Identificador<input value={edit.id} maxLength={40} disabled={!isNew} onChange={(e) => set({ id: slug(e.target.value) })} /></label>
          </div>
          <label className="block">Descripción<textarea value={edit.description} maxLength={300} rows={2} onChange={(e) => set({ description: e.target.value })} /></label>

          <h4>Etapas</h4>
          <p className="small muted">El rol le dice al análisis qué hacer: «reposo» da la línea base, «CVM» la normalización y en «tarea» se buscan repeticiones.</p>
          <table className="data editor">
            <thead><tr><th>Nombre</th><th>Evento</th><th>Rol</th><th className="num">Duración (s)</th><th className="num">Máx. reps</th><th /></tr></thead>
            <tbody>
              {edit.stages.map((s, i) => {
                const upd = (patch: Partial<typeof s>) => set({ stages: edit.stages.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
                const move = (d: number) => { const a = [...edit.stages]; [a[i], a[i + d]] = [a[i + d], a[i]]; set({ stages: a }); };
                return (
                  <tr key={i}>
                    <td><input value={s.label} maxLength={40} aria-label="Nombre" onChange={(e) => upd({ label: e.target.value, event: toEvent(e.target.value) })} /></td>
                    <td><input value={s.event} maxLength={20} aria-label="Evento" className="mono" onChange={(e) => upd({ event: toEvent(e.target.value) })} /></td>
                    <td><select value={s.role} aria-label="Rol" onChange={(e) => upd({ role: e.target.value as Role })}>
                      {Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
                    </select></td>
                    <td className="num"><input type="number" min={1} max={3600} value={s.duration_s ?? ""} placeholder="libre" aria-label="Duración"
                      onChange={(e) => upd({ duration_s: e.target.value === "" ? null : Number(e.target.value) })} /></td>
                    <td className="num"><input type="number" min={1} max={500} value={s.max_reps ?? ""} placeholder="—" aria-label="Máximo de repeticiones" disabled={s.role !== "task"}
                      onChange={(e) => upd({ max_reps: e.target.value === "" ? undefined : Number(e.target.value) })} /></td>
                    <td className="btn-row">
                      <button className="btn" disabled={i === 0} onClick={() => move(-1)} aria-label="Subir">↑</button>
                      <button className="btn" disabled={i === edit.stages.length - 1} onClick={() => move(1)} aria-label="Bajar">↓</button>
                      <button className="btn" onClick={() => set({ stages: edit.stages.filter((_, k) => k !== i) })} aria-label="Quitar">✕</button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <button className="btn" onClick={() => set({ stages: [...edit.stages, { event: "", label: "", duration_s: null, role: "other" }] })}>+ Etapa</button>

          <h4>Termogramas</h4>
          <p className="small muted">Coloca cada toma antes o después de una etapa para que aparezca en su lugar durante la captura; sin etapa, queda como toma suelta.</p>
          <table className="data editor">
            <thead><tr><th>Nombre</th><th>Cuándo</th><th>Etapa</th><th>Posición</th><th /></tr></thead>
            <tbody>
              {edit.thermal.map((m, i) => {
                const upd = (patch: Partial<typeof m>) => set({ thermal: edit.thermal.map((x, k) => (k === i ? { ...x, ...patch } : x)) });
                return (
                  <tr key={i}>
                    <td><input value={m.name} maxLength={12} aria-label="Nombre" className="mono" onChange={(e) => upd({ name: toMoment(e.target.value) })} /></td>
                    <td><input value={m.when} maxLength={80} aria-label="Cuándo" onChange={(e) => upd({ when: e.target.value })} /></td>
                    <td><select value={m.at?.stage ?? ""} aria-label="Etapa" onChange={(e) => upd({ at: e.target.value ? { stage: e.target.value, pos: m.at?.pos ?? "before" } : undefined })}>
                      <option value="">— suelta —</option>
                      {stageEvents.filter(Boolean).map((ev) => <option key={ev} value={ev}>{ev}</option>)}
                    </select></td>
                    <td><select value={m.at?.pos ?? "before"} aria-label="Posición" disabled={!m.at} onChange={(e) => m.at && upd({ at: { stage: m.at.stage, pos: e.target.value as "before" | "after" } })}>
                      <option value="before">antes</option><option value="after">después</option>
                    </select></td>
                    <td><button className="btn" onClick={() => set({ thermal: edit.thermal.filter((_, k) => k !== i) })} aria-label="Quitar">✕</button></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <button className="btn" onClick={() => set({ thermal: [...edit.thermal, { name: `T${edit.thermal.length + 1}`, when: "" }] })}>+ Termograma</button>

          <h4>Vista previa de la captura</h4>
          <ol className="steps">
            {buildSteps(edit).map((s, i) => (
              <li key={i} className="step pending"><span className="step-dot" aria-hidden="true">{s.kind === "thermal" ? "📷" : ""}</span>
                <span>{s.label}</span>{s.kind === "stage" && <span className="muted mono small">{s.duration_s ? `${s.duration_s} s` : "libre"}</span>}</li>
            ))}
          </ol>
          {err && <p className="error-text" role="alert">{err}</p>}
          <div className="btn-row">
            <button className="btn primary" onClick={save} disabled={!edit.name.trim()}>Guardar</button>
            <button className="btn" onClick={() => setEdit(null)}>Cancelar</button>
          </div>
        </div>
      )}
    </div>
  );
}
