import { useEffect, useMemo, useState } from "react";
import { Card, Segmented } from "../components/ui";
import { ROI_SLOTS } from "../thermo/ThermalCanvas";
import { analyze, DEFAULTS, NORM_LABEL, process, ROLE_LABEL, type NormMethod, type Role, type Segment, type Settings, type Signal } from "./analysis";
import EmgResults from "./EmgResults";
import { buildSignal, guessMapping, parseEvents, parseMarkers, parseTable, type Mapping, type Marker, type Table, type Unit } from "./importer";
import type { Result } from "./analysis";
import type { EmgState } from "../thermo/project";

/** Lo que la herramienta entrega al modo combinado. */
export interface EmgOutput { sig: Signal; res: Result; segs: Segment[]; markers: Marker[]; colors: Record<string, string> }
import SignalPlot from "./SignalPlot";

const isEvents = (text: string) => /(^|[,;\t])(event|evento|etiqueta|label)([,;\t]|$)/i.test(text.split(/\r?\n/)[0]);
const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));

/** Herramienta independiente: CSV de EMG de cualquier equipo → filtrado, RMS, repeticiones, fatiga… */
export default function EmgTool({ onOutput, marks = [], initial, onState }: {
  onOutput?: (o: EmgOutput | null) => void; marks?: { t: number; label: string }[];
  initial?: EmgState; onState?: (s: EmgState | null) => void;
} = {}) {
  const [srcSignal, setSrcSignal] = useState<File | null>(null); // Archivos originales, para guardar el análisis
  const [srcEvents, setSrcEvents] = useState<File | null>(null);
  const [table, setTable] = useState<Table | null>(null);
  const [file, setFile] = useState("");
  const [map, setMap] = useState<Mapping | null>(null);
  const [sig, setSig] = useState<Signal | null>(null);
  const [segs, setSegs] = useState<Segment[]>([]);
  const [markers, setMarkers] = useState<Marker[]>([]);
  const [set, setSet] = useState<Settings>(DEFAULTS);
  const [errs, setErrs] = useState<string[]>([]);
  const [notes, setNotes] = useState<string[]>([]);
  const [view, setView] = useState<[number, number]>([0, 1]);
  const [mode, setMode] = useState<"zoom" | "mark">("zoom");
  const [busy, setBusy] = useState(false);

  const onFiles = async (files: File[]) => {
    const e: string[] = [];
    for (const f of files) {
      const text = await f.text();
      try {
        if (isEvents(text)) {
          setSrcEvents(f);
          const mk = parseMarkers(text); setMarkers(mk);
          try { setSegs(parseEvents(text)); } catch (er) { if (!mk.length) throw er; }
          setNotes((n) => [...n, `Eventos importados de ${f.name}`]);
        }
        else { const t = parseTable(text); setTable(t); setFile(f.name); setMap(guessMapping(t)); setSig(null); setSrcSignal(f); }
      } catch (er) { e.push(`${f.name}: ${(er as Error).message}`); }
    }
    setErrs(e);
  };

  const apply = () => {
    if (!table || !map) return;
    try {
      const { sig: s, warnings } = buildSignal(table, map);
      setSig(s); setNotes(warnings); setErrs([]);
      setView([0, s.channels[0].raw.length / s.fs]);
      const xt = map.preset && s.channels.length >= 2 ? { src: 0, dst: 1 } : null;
      setSet((cur) => ({ ...cur, crosstalk: xt, refChannel: 0, maxReps: map.preset ? 20 : cur.maxReps }));
    } catch (er) { setErrs([(er as Error).message]); }
  };

  // Reabrir un análisis guardado: mismo archivo, mismo mapeo, etapas y ajustes
  useEffect(() => {
    if (!initial) return;
    (async () => {
      try {
        const t = parseTable(await initial.signal.text());
        guessMapping(t); // Algunos formatos (OpenSignals) renombran las columnas al reconocerse
        const { sig: s, warnings } = buildSignal(t, initial.mapping);
        setTable(t); setFile(initial.signal.name); setMap(initial.mapping); setSrcSignal(initial.signal);
        if (initial.events) { setSrcEvents(initial.events); setMarkers(parseMarkers(await initial.events.text())); }
        setSig(s); setNotes(warnings); setSegs(initial.segs); setSet({ ...DEFAULTS, ...initial.settings });
        setView([0, s.channels[0].raw.length / s.fs]);
      } catch (er) { setErrs([`No se pudo reabrir la señal: ${(er as Error).message}`]); }
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    onState?.(srcSignal && map && sig ? { signal: srcSignal, events: srcEvents, mapping: map, segs, settings: set } : null);
  }, [srcSignal, srcEvents, map, sig, segs, set]); // eslint-disable-line react-hooks/exhaustive-deps

  // Procesamiento (filtrado, envolventes) y análisis; se recalculan al cambiar ajustes o etapas
  const proc = useMemo(() => (sig ? process(sig, set) : null),
    [sig, set.filter.low, set.filter.high, set.filter.notch, set.filter.order, set.envHz, set.rmsMs, set.rmsOverlap, set.crosstalk?.src, set.crosstalk?.dst]); // eslint-disable-line react-hooks/exhaustive-deps
  const res = useMemo(() => (sig && proc ? analyze(sig, segs, set, proc) : null), [sig, proc, segs, set]);
  useEffect(() => { setBusy(false); }, [res]);
  useEffect(() => { onOutput?.(sig && res ? { sig, res, segs, markers, colors } : null); }, [res, markers]); // eslint-disable-line react-hooks/exhaustive-deps

  const colors = sig ? Object.fromEntries(sig.channels.map((c, i) => [c.name, ROI_SLOTS[i % ROI_SLOTS.length]])) : {};
  const dur = sig ? sig.channels[0].raw.length / sig.fs : 1;
  const S = (patch: Partial<Settings>) => { setBusy(true); setTimeout(() => setSet((c) => ({ ...c, ...patch })), 0); };
  const F = (patch: Partial<Settings["filter"]>) => S({ filter: { ...set.filter, ...patch } });

  if (!table) {
    return (
      <Card title="1 · Sube la señal" subtitle="Un CSV con una columna por canal, de cualquier equipo (Delsys, Noraxon, BITalino, OpenBCI, Arduino, EMG-Termo…). Opcional: un CSV de eventos con las etapas. Todo se procesa en este navegador.">
        <label className="dropzone">
          <input type="file" multiple accept=".csv,.txt,.tsv" onChange={(e) => onFiles([...(e.target.files ?? [])])} />
          <strong>Elegir archivos</strong><span className="muted small">Señal: separador «,», «;», tabulador o espacio; con o sin encabezado · Eventos: tiempo + etiqueta (o inicio, fin, etiqueta)</span>
        </label>
        {errs.map((e) => <p key={e} className="error-text">{e}</p>)}
      </Card>
    );
  }

  return (
    <>
      <Card title="1 · Columnas y unidades" subtitle={`${file}: ${table.rows.toLocaleString("es-MX")} filas, ${table.head.length} columnas.${map?.preset ? ` Formato reconocido: ${map.preset}.` : ""}`}>
        <div className="scroll-x">
          <table className="data preview-table">
            <thead><tr>{table.head.map((h, i) => <th key={i}>{h}</th>)}</tr></thead>
            <tbody>{[0, 1, 2].map((r) => <tr key={r}>{table.cols.map((c, i) => <td key={i} className="mono">{Number.isFinite(c[r]) ? +c[r].toPrecision(8) : "—"}</td>)}</tr>)}</tbody>
          </table>
        </div>
        {map && (
          <>
            <div className="map-grid">
              <label>Columna de tiempo
                <select value={map.time ?? ""} onChange={(e) => setMap({ ...map, time: e.target.value === "" ? null : Number(e.target.value) })}>
                  <option value="">Sin columna (uso la frecuencia)</option>{table.head.map((h, i) => <option key={i} value={i}>{h}</option>)}
                </select>
              </label>
              {map.time !== null && <label>Unidad del tiempo
                <select value={map.timeUnit} onChange={(e) => setMap({ ...map, timeUnit: e.target.value as Mapping["timeUnit"] })}>
                  <option value="s">segundos</option><option value="ms">milisegundos</option><option value="us">microsegundos</option>
                </select></label>}
              <label>Frecuencia de muestreo (Hz)<input inputMode="decimal" value={map.fs} onChange={(e) => setMap({ ...map, fs: num(e.target.value) ?? 0, fsGuessed: false })} />
                {map.fsGuessed && <span className="warn-text small">El archivo no la indica: escríbela (la del equipo)</span>}</label>
              <label>Unidad de la señal
                <select value={map.unit} onChange={(e) => setMap({ ...map, unit: e.target.value as Unit })}>
                  <option value="mV">mV</option><option value="uV">µV</option><option value="V">V</option><option value="counts">cuentas del ADC</option>
                </select>
              </label>
              {map.unit === "counts" && <label>mV por cuenta<input inputMode="decimal" value={map.mvPerCount} onChange={(e) => setMap({ ...map, mvPerCount: num(e.target.value) ?? 1 })} /></label>}
              <label className="check"><input type="checkbox" checked={map.removeOffset} onChange={(e) => setMap({ ...map, removeOffset: e.target.checked })} /> Restar el offset (mediana)</label>
            </div>
            <div className="row-between">
              <p className="small muted">Canales a analizar y su nombre (p. ej. el músculo): {map.channels.length} de {table.head.length - (map.time !== null ? 1 : 0)}</p>
              <span className="btn-row">
                <button className="btn" onClick={() => setMap({ ...map, channels: table.head.map((h, i) => ({ col: i, name: map.channels.find((c) => c.col === i)?.name ?? h })).filter((c) => c.col !== map.time) })}>Todos</button>
                <button className="btn" onClick={() => setMap({ ...map, channels: [] })}>Ninguno</button>
              </span>
            </div>
            <div className="map-grid">
              {table.head.map((h, i) => i !== map.time && (
                <span key={i} className="chan-row">
                  <input type="checkbox" aria-label={`Usar ${h}`} checked={map.channels.some((c) => c.col === i)}
                    onChange={(e) => setMap({ ...map, channels: e.target.checked ? [...map.channels, { col: i, name: h }].sort((a, b) => a.col - b.col) : map.channels.filter((c) => c.col !== i) })} />
                  <input type="text" aria-label={`Nombre de ${h}`} value={map.channels.find((c) => c.col === i)?.name ?? h} disabled={!map.channels.some((c) => c.col === i)}
                    onChange={(e) => setMap({ ...map, channels: map.channels.map((c) => (c.col === i ? { ...c, name: e.target.value.slice(0, 20) || h } : c)) })} />
                </span>
              ))}
            </div>
            <div className="btn-row">
              <button className="btn primary" onClick={apply}>{sig ? "Volver a aplicar" : "Aplicar"}</button>
              <label className="btn">Otro archivo<input type="file" hidden multiple accept=".csv,.txt,.tsv" onChange={(e) => onFiles([...(e.target.files ?? [])])} /></label>
            </div>
          </>
        )}
        {errs.map((e) => <p key={e} className="error-text">{e}</p>)}
        {notes.map((e) => <p key={e} className="small warn-text">{e}</p>)}
      </Card>

      {sig && proc && (
        <Card title="2 · Señal y etapas" subtitle="Señal filtrada (tenue) y envolvente de cada canal. Marca las etapas arrastrando sobre la señal y dales un rol: el análisis no depende de los nombres, solo del rol.">
          <div className="row-between">
            <Segmented label="Arrastrar para" value={mode} onChange={setMode} options={[{ value: "zoom", label: "Acercar" }, { value: "mark", label: "Marcar etapa" }]} />
            <div className="btn-row">
              <button className="btn" onClick={() => setView([0, dur])}>Ver todo</button>
              <label className="btn">Importar eventos<input type="file" hidden accept=".csv,.txt" onChange={async (e) => {
                const f = e.target.files?.[0]; if (!f) return;
                const text = await f.text();
                try { const mk = parseMarkers(text); setMarkers(mk); try { setSegs(parseEvents(text)); } catch (er) { if (!mk.length) throw er; } setErrs([]); } catch (er) { setErrs([`${f.name}: ${(er as Error).message}`]); }
                e.target.value = "";
              }} /></label>
            </div>
          </div>
          <SignalPlot lanes={proc.map((p) => ({ name: p.name, color: colors[p.name], y: p.y, env: p.env, unit: "mV" }))} fs={sig.fs} t0={sig.t0} view={view}
            segments={segs} reps={res?.reps} marks={marks} height={sig.channels.length > 8 ? 64 : sig.channels.length > 3 ? 90 : 130}
            onRange={(a, b) => (mode === "zoom" ? setView([a, b]) : setSegs([...segs, { label: `Etapa ${segs.length + 1}`, role: "task" as Role, a, b }].sort((x, y) => x.a - y.a)))}
            cursorHint={mode === "zoom" ? "Arrastra para acercar; «Ver todo» regresa." : "Arrastra para crear una etapa; luego ajusta su nombre y rol abajo."} />
          <SignalPlot lanes={[{ name: "", color: colors[proc[set.refChannel]?.name ?? proc[0].name], y: proc[set.refChannel]?.env ?? proc[0].env, unit: "" }]} fs={sig.fs} t0={sig.t0} view={[0, dur]}
            segments={[...segs, { label: "", role: "other", a: view[0], b: view[1] }]} height={44} onRange={(a, b) => setView([a, b])} />
          {segs.length > 0 ? (
            <table className="data editor">
              <thead><tr><th>Etapa</th><th>Rol</th><th className="num">Inicio (s)</th><th className="num">Fin (s)</th><th className="num">Duración</th><th /></tr></thead>
              <tbody>{segs.map((g, i) => {
                const up = (p: Partial<Segment>) => setSegs(segs.map((x, k) => (k === i ? { ...x, ...p } : x)));
                return (
                  <tr key={i}>
                    <td><input value={g.label} maxLength={30} aria-label="Nombre de la etapa" onChange={(e) => up({ label: e.target.value })} /></td>
                    <td><select value={g.role} aria-label="Rol" onChange={(e) => up({ role: e.target.value as Role })}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
                    <td className="num"><input type="number" step="0.1" value={+g.a.toFixed(2)} aria-label="Inicio" onChange={(e) => up({ a: Number(e.target.value) })} /></td>
                    <td className="num"><input type="number" step="0.1" value={+g.b.toFixed(2)} aria-label="Fin" onChange={(e) => up({ b: Number(e.target.value) })} /></td>
                    <td className="num mono">{(g.b - g.a).toFixed(1)} s</td>
                    <td className="btn-row"><button className="btn" onClick={() => setView([Math.max(0, g.a - 2), Math.min(dur, g.b + 2)])}>Ver</button><button className="btn" aria-label="Quitar etapa" onClick={() => setSegs(segs.filter((_, k) => k !== i))}>✕</button></td>
                  </tr>
                );
              })}</tbody>
            </table>
          ) : <p className="small muted">Sin etapas: se analiza toda la grabación como una tarea. Para normalizar a la CVM o medir el inicio de la activación, marca una etapa de CVM y una de reposo.</p>}
        </Card>
      )}

      {sig && (
        <Card title="3 · Ajustes del análisis" subtitle="Los valores por defecto son los del proyecto (pasa-banda 20–300 Hz, RMS de 500 ms, envolvente de 3 Hz).">
          <div className="map-grid">
            <label>Pasa-altas (Hz)<input inputMode="decimal" value={set.filter.low ?? ""} placeholder="sin" onChange={(e) => F({ low: num(e.target.value) })} /></label>
            <label>Pasa-bajas (Hz)<input inputMode="decimal" value={set.filter.high} onChange={(e) => F({ high: num(e.target.value) ?? 300 })} /></label>
            <label>Notch
              <select value={set.filter.notch ?? ""} onChange={(e) => F({ notch: e.target.value ? Number(e.target.value) : null })}>
                <option value="">Sin notch</option><option value="60">60 Hz (México, EE. UU.)</option><option value="50">50 Hz (Europa, Sudamérica)</option>
              </select>
            </label>
            <label>Ventana RMS (ms)<input inputMode="numeric" value={set.rmsMs} onChange={(e) => S({ rmsMs: num(e.target.value) ?? 500 })} /></label>
            <label>Envolvente, pasa-bajas (Hz)<input inputMode="decimal" value={set.envHz} onChange={(e) => S({ envHz: num(e.target.value) ?? 3 })} /></label>
            <label>Normalización
              <select value={set.norm} onChange={(e) => S({ norm: e.target.value as NormMethod })}>{Object.entries(NORM_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select>
            </label>
            <label>Canal para detectar repeticiones
              <select value={set.refChannel} onChange={(e) => S({ refChannel: Number(e.target.value) })}>{sig.channels.map((c, i) => <option key={i} value={i}>{c.name}</option>)}</select>
            </label>
            <label>Separación mínima entre repeticiones (s)<input inputMode="decimal" value={set.repMinS} onChange={(e) => S({ repMinS: num(e.target.value) ?? 1 })} /></label>
            <label>Altura mínima del pico (0–1)<input inputMode="decimal" value={set.repRelHeight} onChange={(e) => S({ repRelHeight: Math.min(1, Math.max(0, num(e.target.value) ?? 0.3)) })} /></label>
            <label>Máx. repeticiones por etapa<input inputMode="numeric" value={set.maxReps ?? ""} placeholder="sin límite" onChange={(e) => S({ maxReps: num(e.target.value) })} /></label>
            <label>Umbral de inicio (k·DE del reposo)<input inputMode="decimal" value={set.onsetK} onChange={(e) => S({ onsetK: num(e.target.value) ?? 3 })} /></label>
            {sig.channels.length >= 2 && (
              <label>Fuga entre canales
                <select value={set.crosstalk ? `${set.crosstalk.src}>${set.crosstalk.dst}` : ""} onChange={(e) => {
                  const [a, b] = e.target.value.split(">").map(Number); S({ crosstalk: e.target.value ? { src: a, dst: b } : null });
                }}>
                  <option value="">Sin corrección</option>
                  {sig.channels.flatMap((a, i) => sig.channels.map((b, j) => (i !== j ? <option key={`${i}>${j}`} value={`${i}>${j}`}>Quitar {a.name} de {b.name}</option> : null)))}
                </select>
              </label>
            )}
            <label className="check"><input type="checkbox" checked={set.phases} onChange={(e) => S({ phases: e.target.checked })} /> Dividir cada repetición en 3 fases</label>
          </div>
          <p className="small muted">«Fuga entre canales»: en ADC multiplexados (p. ej. ESP32) parte de un canal aparece en otro; se estima y resta cada 0.5 s. {busy && <strong>Recalculando…</strong>}</p>
        </Card>
      )}

      {sig && res && <EmgResults sig={sig} res={res} segs={segs} set={set} colors={colors} onView={setView} />}
    </>
  );
}
