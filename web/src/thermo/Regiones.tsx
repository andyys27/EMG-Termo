import { useState } from "react";
import { Card, Segmented } from "../components/ui";
import { fromRoisJson, toRoisJson, type Matrix, type Shape } from "./core";
import ThermalCanvas, { type Tool } from "./ThermalCanvas";
import { download } from "./types";

const TOOLS: { value: Tool; label: string }[] = [
  { value: "select", label: "Seleccionar" }, { value: "rect", label: "Rectángulo" }, { value: "polygon", label: "Polígono" },
];
const HELP: Record<string, string> = {
  select: "Clic en una región para elegirla; arrástrala para moverla. En un polígono elegido, arrastra sus vértices.",
  rect: "Arrastra para dibujar un rectángulo.",
  polygon: "Clic para cada vértice. Para cerrar: clic en el primer vértice o doble clic. Esc cancela.",
};

export default function Regiones({ m, refLabel, range, shapes, setShapes, colors, photo, onError }: {
  m: Matrix; refLabel: string; range: [number, number]; shapes: Shape[]; setShapes: (s: Shape[]) => void;
  colors: Record<string, string>; photo?: string; onError: (e: string) => void;
}) {
  const [tool, setTool] = useState<Tool>("rect");
  const [sel, setSel] = useState<number | null>(null);
  const [hover, setHover] = useState<{ x: number; y: number; t: number } | null>(null);
  const s = sel !== null ? shapes[sel] : null;
  const upd = (patch: Partial<Shape>) => sel !== null && setShapes(shapes.map((r, i) => (i === sel ? ({ ...r, ...patch } as Shape) : r)));
  const unique = new Set(shapes.map((r) => r.name)).size === shapes.length;
  const nextName = () => { let k = shapes.filter((x) => x.kind === "roi").length + 1; while (shapes.some((x) => x.name === `ROI_${k}`)) k++; return `ROI_${k}`; };

  return (
    <Card title="2 · Regiones de interés" subtitle={`Dibuja sobre la referencia (${refLabel}). Las zonas excluidas (electrodos, cinta, etc.) se restan de todas las ROI que tocan. En las demás imágenes las regiones se desplazan con la alineación.`}>
      <div className="row-between">
        <Segmented label="Herramienta" value={tool} onChange={(t) => { setTool(t); if (t !== "select") setSel(null); }} options={TOOLS} />
        <span className="small muted">{HELP[tool]}</span>
      </div>
      <div className="roi-editor">
        <div>
          <ThermalCanvas m={m} range={range} shapes={shapes} colors={colors} selected={sel} tool={tool} label={`Referencia ${refLabel}: dibuja las ROI`}
            onSelect={setSel} onHover={setHover}
            onChange={(i, sh) => setShapes(shapes.map((x, k) => (k === i ? sh : x)))}
            onShape={(sh) => { setShapes([...shapes, { ...sh, name: nextName() }]); setSel(shapes.length); setTool("select"); }} />
          <p className="small muted mono">{hover ? `x ${hover.x} · y ${hover.y} · ${Number.isFinite(hover.t) ? `${hover.t.toFixed(2)} °C` : "sin dato"}` : "Pasa el cursor para ver la temperatura"}</p>
          {photo && <details className="table-toggle"><summary>Foto visible de la referencia</summary><img src={photo} alt="Foto visible de la cámara" className="photo" /></details>}
        </div>
        <div>
          <ul className="roi-list">
            {shapes.map((r, i) => (
              <li key={i} className={sel === i ? "sel" : ""}>
                <button className="roi-pick" onClick={() => { setSel(i); setTool("select"); }}>
                  <i className="key-rect" style={{ background: r.kind === "roi" ? colors[r.name] : "transparent", border: r.kind === "exclude" ? "1px dashed var(--ink-2)" : undefined }} />
                  {r.name}<span className="muted small">{r.kind === "exclude" ? " · excluida" : ""} · {r.type === "rect" ? `${r.w}×${r.h}` : `polígono de ${r.points.length}`}</span>
                </button>
              </li>
            ))}
          </ul>
          {!shapes.length && <p className="muted small">Sin regiones todavía.</p>}
          {s && (
            <div className="roi-form">
              <label>Nombre<input value={s.name} maxLength={24} onChange={(e) => upd({ name: e.target.value.replace(/[^\p{L}\p{N}_ -]/gu, "") })} /></label>
              <label>Tipo<select value={s.kind} onChange={(e) => upd({ kind: e.target.value as Shape["kind"] })}><option value="roi">ROI</option><option value="exclude">Zona excluida</option></select></label>
              {s.type === "rect" && (["x", "y", "w", "h"] as const).map((k) => (
                <label key={k}>{k}<input type="number" className="num-input" value={s[k]} min={k === "w" || k === "h" ? 1 : 0}
                  onChange={(e) => upd({ [k]: Math.max(k === "w" || k === "h" ? 1 : 0, Math.round(Number(e.target.value) || 0)) })} /></label>
              ))}
              {s.type === "rect" && <button className="btn" onClick={() => upd({ type: "polygon", points: [[s.x, s.y], [s.x + s.w, s.y], [s.x + s.w, s.y + s.h], [s.x, s.y + s.h]] } as Partial<Shape>)}>Convertir en polígono</button>}
              <button className="btn" onClick={() => { setShapes([...shapes, { ...s, name: `${s.name}_copia` }]); setSel(shapes.length); }}>Duplicar</button>
              <button className="btn danger" onClick={() => { setShapes(shapes.filter((_, i) => i !== sel)); setSel(null); }}>Borrar</button>
            </div>
          )}
          {!unique && <p className="warn-text small">Hay nombres repetidos: cada región necesita un nombre distinto.</p>}
          <div className="btn-row">
            <button className="btn" disabled={!shapes.length} onClick={() => download("rois.json", JSON.stringify(toRoisJson(shapes, m, refLabel), null, 2), "application/json")}>Exportar ROI</button>
            <label className="btn">Importar ROI<input type="file" hidden accept=".json" onChange={async (e) => {
              const f = e.target.files?.[0]; if (!f) return;
              try { setShapes(fromRoisJson(JSON.parse(await f.text()))); setSel(null); } catch (er) { onError(`${f.name}: ${(er as Error).message}`); }
              e.target.value = "";
            }} /></label>
          </div>
          <p className="small muted">El JSON tiene el formato de config/thermal_rois.json (rectángulos y polígonos), así que sirve también para el análisis en Python.</p>
        </div>
      </div>
    </Card>
  );
}
