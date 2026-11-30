import { useRef, useState } from "react";
import TermoTool from "./TermoTool";
import EmgTool from "../emg/EmgTool";
import Combinado from "./Combinado";
import { NORM_LABEL } from "../emg/analysis";
import { downloadBlob, openProject, saveProject, type Mode, type Project } from "./project";

const MODES: { id: Mode; title: string; text: string }[] = [
  { id: "termo", title: "Solo termografía", text: "CSV, JPG radiométrico o imagen con paleta: ROI, alineación, histogramas, perfiles y mapas de ΔT." },
  { id: "emg", title: "Solo EMG", text: "CSV de cualquier equipo y número de canales: filtrado, RMS, repeticiones, fatiga, co-contracción y espectro." },
  { id: "ambos", title: "EMG + termografía", text: "Ambas en una línea de tiempo común: actividad entre termogramas, ΔT y su relación." },
];

/** Encabezado que solo aparece al imprimir: qué se analizó y con qué parámetros. */
function PrintHeader({ p }: { p: Partial<Project> & { mode: Mode } }) {
  const e = p.emg, t = p.termo, s = e?.settings;
  return (
    <div className="print-only print-header">
      <h1>Informe de análisis · EMG-Termo</h1>
      <p>{MODES.find((m) => m.id === p.mode)?.title} · {new Date().toLocaleString("es-MX", { dateStyle: "long", timeStyle: "short" })}</p>
      <table className="data">
        <tbody>
          {e && <tr><th>Señal EMG</th><td>{e.signal.name}{e.events ? ` · eventos: ${e.events.name}` : ""} · {e.mapping.fs} Hz · canales: {e.mapping.channels.map((c) => c.name).join(", ")}</td></tr>}
          {s && <tr><th>Procesamiento EMG</th><td>Pasa-banda {s.filter.low ?? 0}–{s.filter.high} Hz (Butterworth {s.filter.order}.º orden, fase cero){s.filter.notch ? `, notch ${s.filter.notch} Hz` : ""} · RMS {s.rmsMs} ms · envolvente {s.envHz} Hz · {NORM_LABEL[s.norm]}{s.crosstalk ? " · corrección de fuga entre canales" : ""}</td></tr>}
          {e && e.segs.length > 0 && <tr><th>Etapas</th><td>{e.segs.map((g) => `${g.label} (${g.a.toFixed(1)}–${g.b.toFixed(1)} s)`).join(" · ")}</td></tr>}
          {t && <tr><th>Termogramas</th><td>{t.images.map((i) => i.label).join(", ")} · referencia del ΔT: {t.images.find((i) => i.id === t.refId)?.label ?? t.images[0]?.label} · {t.align ? "alineados por bordes" : "sin alinear"}</td></tr>}
          {t && <tr><th>Regiones</th><td>{t.shapes.map((r) => `${r.name}${r.kind === "exclude" ? " (excluida)" : ""}`).join(", ") || "—"}</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

/** Análisis independiente del proyecto: el usuario trae sus archivos y no necesita seguir ningún protocolo.
 *  El análisis se puede guardar en un archivo .emgtermo, reabrirlo después e imprimirlo como informe. */
export default function Analizar() {
  const [mode, setMode] = useState<Mode>("termo");
  const [initial, setInitial] = useState<Project | null>(null);
  const [gen, setGen] = useState(0); // Cambia para montar de nuevo la herramienta al abrir un análisis
  const [state, setState] = useState<Partial<Project>>({});
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const current: Project | null = mode === "termo" ? (state.termo?.files.length ? { mode, termo: state.termo } : null)
    : mode === "emg" ? (state.emg ? { mode, emg: state.emg } : null)
    : (state.emg || state.termo?.files.length ? { mode, emg: state.emg, termo: state.termo, sync: state.sync } : null);

  const save = async () => {
    if (!current) return;
    setBusy(true); setMsg("");
    try {
      const blob = await saveProject(current);
      downloadBlob(blob, `analisis_${mode}_${new Date().toISOString().slice(0, 10)}.emgtermo`);
      setMsg(`Análisis guardado (${(blob.size / 1e6).toFixed(1)} MB). Ábrelo después con «Abrir análisis».`);
    } catch (e) { setMsg(`No se pudo guardar: ${(e as Error).message}`); }
    setBusy(false);
  };
  const open = async (f: File) => {
    setBusy(true); setMsg("");
    try {
      const p = await openProject(f);
      setState({}); setMode(p.mode); setInitial(p); setGen((g) => g + 1);
      setMsg(`Análisis del ${new Date(p.saved).toLocaleString("es-MX", { dateStyle: "medium", timeStyle: "short" })} reabierto.`);
    } catch (e) { setMsg(`No se pudo abrir ${f.name}: ${(e as Error).message}`); }
    setBusy(false);
  };
  const pick = (m: Mode) => { if (m === mode) return; setMode(m); setInitial(null); setState({}); setGen((g) => g + 1); };

  return (
    <div>
      <div className="page-intro">
        <p className="label">Herramientas</p>
        <h2>Analiza <em className="hl">tus</em> datos</h2>
        <p className="lead">Sin protocolo fijo ni instalación: elige qué datos tienes, súbelos y obtén los resultados. Todo se calcula en este navegador; los archivos no se envían a ningún servidor.</p>
      </div>
      <div className="cards-3 no-print" role="radiogroup" aria-label="Tipo de datos">
        {MODES.map((m) => (
          <button key={m.id} role="radio" aria-checked={mode === m.id} className={`nav-card mode-card ${mode === m.id ? "on" : ""}`} onClick={() => pick(m.id)}>
            <strong>{m.title}</strong><span className="muted">{m.text}</span>
          </button>
        ))}
      </div>
      <div className="toolbar no-print">
        <button className="btn" onClick={() => fileRef.current?.click()} disabled={busy}>Abrir análisis…</button>
        <input ref={fileRef} type="file" hidden accept=".emgtermo,.json,.gz" onChange={(e) => { const f = e.target.files?.[0]; if (f) open(f); e.target.value = ""; }} />
        <button className="btn" onClick={save} disabled={!current || busy}>Guardar análisis</button>
        <button className="btn" onClick={() => window.print()} disabled={!current}>Imprimir informe / PDF</button>
        <span className="small muted">{busy ? "Trabajando…" : msg || "Guarda el análisis en un archivo para seguirlo después; incluye los archivos originales y tus ajustes."}</span>
      </div>
      {current && <PrintHeader p={{ ...state, mode }} />}
      <div className="tool-body" key={gen}>
        {mode === "termo" && <TermoTool initial={initial?.termo} onState={(t) => setState({ termo: t })} />}
        {mode === "emg" && <EmgTool initial={initial?.emg} onState={(e) => setState({ emg: e ?? undefined })} />}
        {mode === "ambos" && <Combinado initial={initial ?? undefined} onState={setState} />}
      </div>
    </div>
  );
}
