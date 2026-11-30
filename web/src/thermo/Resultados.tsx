import { useMemo, useState } from "react";
import { CartesianGrid, LabelList, Line, LineChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS, Card, GRID, Legend, Segmented, TableView, Tip, fmt, signed } from "../components/ui";
import { difference, histogram, profile, roiPixels, statsOf, STAT_LABEL, values, type Shape, type Stats } from "./core";
import ThermalCanvas, { ColorBar } from "./ThermalCanvas";
import { download, type Ready } from "./types";

type Metric = "mean" | "median" | "max" | "min" | "p90" | "sd";
const METRICS: { value: Metric; label: string }[] = (["mean", "median", "max", "min", "p90", "sd"] as Metric[]).map((k) => ({ value: k, label: STAT_LABEL[k] }));
type Pt = [number, number];

function ImagePicker({ imgs, value, onChange, label = "Imagen" }: { imgs: Ready[]; value: string; onChange: (id: string) => void; label?: string }) {
  return (
    <label className="inline-select">{label}
      <select value={value} onChange={(e) => onChange(e.target.value)}>{imgs.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}</select>
    </label>
  );
}

const ttRows = (payload: readonly { dataKey?: unknown; stroke?: unknown; value?: unknown }[], f: (v: number) => string) =>
  payload.filter((p) => p.value !== null && p.value !== undefined).map((p) => ({ name: String(p.dataKey).replace(/__ref$/, " (ref.)"), color: String(p.stroke), value: f(p.value as number) }));

export default function Resultados({ imgs, ref, shapes, colors, range }: {
  imgs: Ready[]; ref: Ready; shapes: Shape[]; colors: Record<string, string>; range: [number, number];
}) {
  const rois = shapes.filter((s) => s.kind === "roi");
  const [metric, setMetric] = useState<Metric>("mean");
  const [mode, setMode] = useState<"abs" | "delta">("delta");
  const [pickId, setPickId] = useState(imgs.at(-1)!.id);
  const pick = imgs.find((i) => i.id === pickId) ?? imgs.at(-1)!;
  const [histRef, setHistRef] = useState(true);
  const [line, setLine] = useState<[Pt, Pt] | null>(null);
  const [pair, setPair] = useState<[string, string]>(["", ""]);
  const [marks, setMarks] = useState(true);

  // Píxeles y estadísticos de cada ROI en cada imagen (con su corrimiento)
  const px = useMemo(() => new Map(imgs.map((im) => [im.id, roiPixels(im.m.w, im.m.h, shapes, im.shift.dx, im.shift.dy)])), [imgs, shapes]);
  const st = useMemo(() => new Map(imgs.map((im) => [im.id, Object.fromEntries(rois.map((r) => [r.name, statsOf(im.m, px.get(im.id)![r.name])]))])), [imgs, px, rois]);
  const S = (id: string, roi: string) => st.get(id)?.[roi] as Stats | null | undefined;
  const dlt = (id: string, roi: string, k: Metric = "mean") => { const a = S(id, roi), b = S(ref.id, roi); return a && b ? a[k] - b[k] : null; };

  // Tendencia
  const trend = imgs.map((im) => ({ label: im.label, ...Object.fromEntries(rois.map((r) => [r.name, mode === "delta" ? dlt(im.id, r.name, metric) : S(im.id, r.name)?.[metric] ?? null])) }));
  const deltaMode = mode === "delta";

  // Histograma de la imagen elegida (y la referencia, punteada)
  const hist = useMemo(() => {
    const all = rois.flatMap((r) => [...values(pick.m, px.get(pick.id)![r.name]), ...(histRef ? values(ref.m, px.get(ref.id)![r.name]) : [])]);
    if (!all.length) return { rows: [], step: 0 };
    let lo = Infinity, hi = -Infinity;
    for (const v of all) { lo = Math.min(lo, v); hi = Math.max(hi, v); }
    const step = Math.max(0.1, Math.round(((hi - lo) / 30) * 10) / 10);
    lo = Math.floor(lo / step) * step; const bins = Math.max(1, Math.ceil((hi - lo) / step + 1e-9));
    const H: Record<string, number[]> = Object.fromEntries(rois.flatMap((r): [string, number[]][] => [[r.name, histogram(values(pick.m, px.get(pick.id)![r.name]), lo, lo + bins * step, bins)],
      ...(histRef && pick.id !== ref.id ? [[`${r.name}__ref`, histogram(values(ref.m, px.get(ref.id)![r.name]), lo, lo + bins * step, bins)] as [string, number[]]] : [])]));
    return { step, rows: Array.from({ length: bins }, (_, k) => ({ t: lo + (k + 0.5) * step, ...Object.fromEntries(Object.entries(H).map(([n, h]) => [n, h[k]])) })) };
  }, [pick, ref, px, rois, histRef]);

  // Perfil (la línea se dibuja en coordenadas de la referencia y se desplaza con cada imagen)
  const prof = useMemo(() => {
    if (!line) return [];
    const a = profile(pick.m, line[0], line[1], pick.shift.dx, pick.shift.dy), b = profile(ref.m, line[0], line[1]);
    return a.map((p, k) => ({ d: p.d, img: p.t, ref: pick.id === ref.id ? null : b[k]?.t ?? null }));
  }, [line, pick, ref]);

  // Mapa de diferencias
  const diff = useMemo(() => (pick.id === ref.id ? null : difference(ref.m, pick.m, pick.shift.dx, pick.shift.dy)), [pick, ref]);
  const diffRange = useMemo((): [number, number] => {
    if (!diff) return [-1, 1];
    const v = Array.from(diff.data).filter(Number.isFinite).map(Math.abs).sort((a, b) => a - b);
    const r = Math.max(0.5, Math.ceil((v[Math.floor(v.length * 0.98)] ?? 1) * 2) / 2);
    return [-r, r];
  }, [diff]);
  const diffStats = useMemo(() => diff && Object.fromEntries(rois.map((r) => [r.name, statsOf(diff, px.get(ref.id)![r.name])])), [diff, rois, px, ref]);

  const exportCsv = () => {
    const keys: Metric[] = ["mean", "median", "min", "max", "sd", "p90"];
    const head = ["archivo", "momento", "fuente", "roi", ...keys.map((k) => `${k}_c`), "p10_c", "n_px", "delta_media_c", "max_x", "max_y", "dx_px", "dy_px", "alineacion"];
    const rows = imgs.flatMap((im) => rois.map((r) => {
      const s = S(im.id, r.name);
      return [im.file, im.label, im.source, r.name, ...keys.map((k) => s?.[k]), s?.p10, s?.n, dlt(im.id, r.name), s?.maxAt[0], s?.maxAt[1], im.shift.dx, im.shift.dy, im.score]
        .map((v) => (typeof v === "number" ? (Number.isInteger(v) ? String(v) : v.toFixed(3)) : v ?? "")).join(",");
    }));
    download("termografia_roi.csv", [head.join(","), ...rows].join("\n"), "text/csv");
  };

  const lineLabels = rois.length <= 4;
  const endLabel = (name: string, n: number) => <LabelList dataKey={name} content={({ x, y, index }) => index === n - 1 ?
    <text x={Number(x) + 10} y={Number(y) + 4} fontSize={12} fill="var(--ink)">{name}</text> : null} />;
  const roiLegend = rois.length > 1 && <Legend items={rois.map((r) => ({ name: r.name, color: colors[r.name], kind: "line" as const }))} />;

  return (
    <>
      <Card title="3 · Evolución entre imágenes" subtitle={`${STAT_LABEL[metric]} de cada ROI${deltaMode ? `, como cambio respecto a ${ref.label}` : ""} (°C).`}>
        <div className="row-between">
          <Segmented label="Métrica" value={metric} onChange={setMetric} options={METRICS} />
          <Segmented label="Escala" value={mode} onChange={setMode} options={[{ value: "delta", label: "Cambio (Δ)" }, { value: "abs", label: "Absoluta" }]} />
        </div>
        {roiLegend}
        <ResponsiveContainer width="100%" height={300}>
          <LineChart data={trend} margin={{ top: 16, right: lineLabels ? 72 : 16, bottom: 8, left: 0 }}>
            <CartesianGrid {...GRID} />
            <XAxis dataKey="label" {...AXIS} />
            <YAxis {...AXIS} width={70} domain={["auto", "auto"]} tickFormatter={(v) => fmt(v, 2)} unit=" °C" />
            {deltaMode && <ReferenceLine y={0} stroke="var(--axis)" />}
            <Tooltip cursor={{ stroke: "var(--axis)" }} content={({ active, payload, label }) => active && payload?.length ?
              <Tip title={String(label)} rows={ttRows(payload, (v) => (deltaMode ? signed(v, 2, " °C") : fmt(v, 2, " °C")))} /> : null} />
            {rois.map((r) => (
              <Line key={r.name} dataKey={r.name} stroke={colors[r.name]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)", fill: colors[r.name] }}
                activeDot={{ r: 5 }} isAnimationActive={false} connectNulls>{lineLabels && endLabel(r.name, trend.length)}</Line>
            ))}
          </LineChart>
        </ResponsiveContainer>
        <TableView head={["Imagen", ...rois.map((r) => `${r.name} ${deltaMode ? "Δ" : ""}${STAT_LABEL[metric].toLowerCase()}`)]} numeric={rois.map((_, i) => i + 1)}
          rows={trend.map((t) => [t.label, ...rois.map((r) => (deltaMode ? signed((t as Record<string, unknown>)[r.name] as number) : fmt((t as Record<string, unknown>)[r.name] as number)))])} />
      </Card>

      <Card title="Estadísticos por región" subtitle={`Todas las métricas de ${pick.label}. Δ es la diferencia de la media respecto a ${ref.label}. «Máx. en» es el píxel más caliente (marcado en las imágenes de abajo).`}>
        <div className="row-between">
          <ImagePicker imgs={imgs} value={pick.id} onChange={setPickId} />
          <button className="btn" onClick={exportCsv}>Descargar CSV (todas las imágenes)</button>
        </div>
        <div className="scroll-x">
          <table className="data">
            <thead><tr><th>ROI</th>{["Media", "Mediana", "Mín.", "Máx.", "Rango", "DE", "P10", "P90", "Píxeles", "Δ media", "Máx. en"].map((h) => <th key={h} className="num">{h}</th>)}</tr></thead>
            <tbody>
              {rois.map((r) => {
                const s = S(pick.id, r.name);
                return (
                  <tr key={r.name}>
                    <td><i className="key-rect" style={{ background: colors[r.name] }} /> {r.name}</td>
                    {s ? <>
                      <td className="num">{fmt(s.mean)}</td><td className="num">{fmt(s.median)}</td><td className="num">{fmt(s.min)}</td><td className="num">{fmt(s.max)}</td>
                      <td className="num">{fmt(s.max - s.min)}</td><td className="num">{fmt(s.sd)}</td><td className="num">{fmt(s.p10)}</td><td className="num">{fmt(s.p90)}</td>
                      <td className="num">{s.n}</td><td className="num">{pick.id === ref.id ? "ref." : signed(dlt(pick.id, r.name))}</td><td className="num mono">{s.maxAt.join(", ")}</td>
                    </> : <td colSpan={11} className="muted">Sin píxeles válidos (la región quedó fuera de la imagen o toda excluida)</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="small muted">Temperaturas en °C. Píxeles = área de la región sin zonas excluidas. La exactitud depende de la fuente: CSV y JPG radiométrico ±0.05 °C de resolución; imagen por color, el paso de la paleta.</p>
      </Card>

      <div className="grid2 cols">
        <Card title="Histograma" subtitle={`Distribución de temperaturas dentro de cada ROI en ${pick.label} (% de los píxeles de la región, clases de ${fmt(hist.step, 1)} °C)${histRef && pick.id !== ref.id ? `; punteado: ${ref.label}` : ""}.`}>
          <div className="row-between">
            <ImagePicker imgs={imgs} value={pick.id} onChange={setPickId} />
            {pick.id !== ref.id && <label className="check small"><input type="checkbox" checked={histRef} onChange={(e) => setHistRef(e.target.checked)} /> Comparar con {ref.label}</label>}
          </div>
          {roiLegend}
          <ResponsiveContainer width="100%" height={260}>
            <LineChart data={hist.rows} margin={{ top: 12, right: 16, bottom: 8, left: 0 }}>
              <CartesianGrid {...GRID} />
              <XAxis dataKey="t" type="number" domain={["dataMin", "dataMax"]} {...AXIS} tickFormatter={(v) => fmt(v, 1)} unit=" °C" />
              <YAxis {...AXIS} width={48} tickFormatter={(v) => `${Math.round(v)} %`} />
              <Tooltip cursor={{ stroke: "var(--axis)" }} content={({ active, payload, label }) => active && payload?.length ?
                <Tip title={`${fmt(Number(label), 2)} °C`} rows={ttRows(payload, (v) => `${fmt(v, 1)} %`)} /> : null} />
              {rois.flatMap((r) => [
                <Line key={r.name} dataKey={r.name} type="stepAfter" stroke={colors[r.name]} strokeWidth={2} dot={false} isAnimationActive={false} />,
                histRef && pick.id !== ref.id ? <Line key={`${r.name}__ref`} dataKey={`${r.name}__ref`} type="stepAfter" stroke={colors[r.name]} strokeWidth={2} strokeDasharray="4 3" strokeOpacity={0.7} dot={false} isAnimationActive={false} /> : null,
              ])}
            </LineChart>
          </ResponsiveContainer>
        </Card>

        <Card title="Perfil de temperatura" subtitle={line ? `Temperatura a lo largo de la línea A→B en ${pick.label}${pick.id !== ref.id ? ` (gris: ${ref.label})` : ""}.` : "Arrastra sobre la imagen para trazar una línea (p. ej. de un muslo al otro)."}>
          <ImagePicker imgs={imgs} value={pick.id} onChange={setPickId} />
          <ThermalCanvas m={pick.m} range={range} shapes={shapes} colors={colors} shift={pick.shift} tool="line" line={line} onLine={setLine} label={`Traza el perfil sobre ${pick.label}`} />
          {line && (
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={prof} margin={{ top: 12, right: 16, bottom: 8, left: 0 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="d" type="number" domain={[0, "dataMax"]} {...AXIS} tickFormatter={(v) => `${Math.round(v)}`} unit=" px" />
                <YAxis {...AXIS} width={64} domain={["auto", "auto"]} tickFormatter={(v) => fmt(v, 1)} unit=" °C" />
                <Tooltip cursor={{ stroke: "var(--axis)" }} content={({ active, payload, label }) => active && payload?.length ?
                  <Tip title={`${Math.round(Number(label))} px desde A`} rows={payload.filter((p) => p.value != null).map((p) => ({ name: p.dataKey === "img" ? pick.label : ref.label, color: String(p.stroke), value: fmt(p.value as number, 2, " °C") }))} /> : null} />
                <Line dataKey="ref" stroke="var(--ink-3)" strokeWidth={2} strokeDasharray="4 3" dot={false} isAnimationActive={false} connectNulls />
                <Line dataKey="img" stroke="var(--ink)" strokeWidth={2} dot={false} isAnimationActive={false} connectNulls />
              </LineChart>
            </ResponsiveContainer>
          )}
          {line && <button className="btn" onClick={() => setLine(null)}>Borrar línea</button>}
        </Card>
      </div>

      <div className="grid2 cols">
        <Card title="Mapa de diferencias" subtitle={diff ? `${pick.label} − ${ref.label}, píxel a píxel con la alineación aplicada. Rojo: se calentó; azul: se enfrió.` : "Elige una imagen distinta de la referencia."}>
          <ImagePicker imgs={imgs} value={pick.id} onChange={setPickId} />
          {diff && <>
            <ThermalCanvas m={diff} range={diffRange} diverging shapes={shapes} colors={colors} label={`Diferencia ${pick.label} menos ${ref.label}`} />
            <ColorBar range={diffRange} diverging />
            <table className="data">
              <thead><tr><th>ROI</th><th className="num">Δ media</th><th className="num">Δ mín.</th><th className="num">Δ máx.</th><th className="num">% de píxeles que subió</th></tr></thead>
              <tbody>{rois.map((r) => {
                const d = diffStats?.[r.name];
                const up = d ? values(diff, px.get(ref.id)![r.name]).filter((v) => v > 0).length / d.n * 100 : null;
                return <tr key={r.name}><td>{r.name}</td><td className="num">{signed(d?.mean)}</td><td className="num">{signed(d?.min)}</td><td className="num">{signed(d?.max)}</td><td className="num">{fmt(up, 0)} %</td></tr>;
              })}</tbody>
            </table>
          </>}
        </Card>

        <Card title="Puntos extremos" subtitle={`Píxel más caliente y más frío de cada ROI en ${pick.label}.`}>
          <div className="row-between">
            <ImagePicker imgs={imgs} value={pick.id} onChange={setPickId} />
            <label className="check small"><input type="checkbox" checked={marks} onChange={(e) => setMarks(e.target.checked)} /> Mostrar marcas</label>
          </div>
          <ThermalCanvas m={pick.m} range={range} shapes={shapes} colors={colors} shift={pick.shift} label={`Puntos extremos en ${pick.label}`}
            markers={marks ? rois.flatMap((r) => { const s = S(pick.id, r.name); return s ? [{ at: [s.maxAt[0] - pick.shift.dx, s.maxAt[1] - pick.shift.dy] as Pt, color: colors[r.name], kind: "max" as const }, { at: [s.minAt[0] - pick.shift.dx, s.minAt[1] - pick.shift.dy] as Pt, color: colors[r.name], kind: "min" as const }] : []; }) : []} />
          <ColorBar range={range} />
        </Card>
      </div>

      {rois.length > 1 && (
        <Card title="Asimetría entre dos regiones" subtitle="Diferencia de la temperatura media entre dos ROI en cada imagen (p. ej. pierna evaluada menos control) y su cambio respecto a la referencia.">
          <div className="form-row">
            {[0, 1].map((k) => (
              <label key={k}>{k ? "menos" : "Región"}
                <select value={pair[k]} onChange={(e) => setPair(k ? [pair[0], e.target.value] : [e.target.value, pair[1]])}>
                  <option value="">—</option>{rois.map((r) => <option key={r.name}>{r.name}</option>)}
                </select>
              </label>
            ))}
          </div>
          {pair[0] && pair[1] && pair[0] !== pair[1] && (
            <table className="data">
              <thead><tr><th>Imagen</th><th className="num">{pair[0]} − {pair[1]} (°C)</th><th className="num">Cambio respecto a {ref.label}</th></tr></thead>
              <tbody>
                {imgs.map((im) => {
                  const d = (id: string) => { const a = S(id, pair[0]), b = S(id, pair[1]); return a && b ? a.mean - b.mean : null; };
                  const a = d(im.id), a0 = d(ref.id);
                  return <tr key={im.id}><td>{im.label}</td><td className="num">{signed(a)}</td><td className="num">{a !== null && a0 !== null ? signed(a - a0) : "—"}</td></tr>;
                })}
              </tbody>
            </table>
          )}
        </Card>
      )}
    </>
  );
}
