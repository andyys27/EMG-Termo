import { useEffect, useMemo, useState } from "react";
import { CartesianGrid, Line, LineChart, ReferenceArea, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS, Card, GRID, Legend, TableView, Tip, fmt, signed } from "../components/ui";
import type { Segment } from "../emg/analysis";
import EmgTool, { type EmgOutput } from "../emg/EmgTool";
import TermoTool, { type TermoOutput } from "./TermoTool";
import { download } from "./types";
import type { Project } from "./project";

const ROLE_BAND: Record<string, string> = { rest: "rgba(118,118,118,0.10)", mvc: "rgba(244,114,48,0.10)", task: "rgba(37,125,224,0.08)", recovery: "rgba(0,184,148,0.08)" };

function pearson(x: number[], y: number[]) {
  const n = x.length; if (n < 3) return NaN;
  const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  return sxy / Math.sqrt(sxx * syy);
}
const ranks = (v: number[]) => { const o = v.map((x, i) => ({ x, i })).sort((a, b) => a.x - b.x), r = new Array(v.length); o.forEach((e, k) => { r[e.i] = k + 1; }); return r; };
const spearman = (x: number[], y: number[]) => pearson(ranks(x), ranks(y));

/** EMG y termografía de la misma sesión en una línea de tiempo común. Cada termograma se ubica en el
 *  tiempo de la señal (por su marca en el archivo de eventos o a mano) y se compara con la actividad
 *  muscular acumulada desde la imagen de referencia. */
export default function Combinado({ initial, onState }: { initial?: Project; onState?: (p: Partial<Project>) => void } = {}) {
  const [emg, setEmg] = useState<EmgOutput | null>(null);
  const [termo, setTermo] = useState<TermoOutput | null>(null);
  const [manual, setManual] = useState<Record<string, number | null>>(initial?.sync ?? {});
  const [st, setSt] = useState<Partial<Project>>({});
  useEffect(() => { onState?.({ ...st, sync: manual }); }, [st, manual]); // eslint-disable-line react-hooks/exhaustive-deps

  // Tiempo de cada termograma: manual > marca THERMAL_<nombre> o <nombre> en los eventos
  const times = useMemo(() => {
    const out: Record<string, number | null> = {};
    for (const im of termo?.imgs ?? []) {
      const mk = emg?.markers.find((m) => m.label === `THERMAL_${im.label}` || m.label === im.label);
      out[im.id] = manual[im.id] !== undefined ? manual[im.id] : mk ? mk.t : null;
    }
    return out;
  }, [termo, emg, manual]);
  const thermalMarkers = emg?.markers.filter((m) => /^THERMAL_/.test(m.label)) ?? [];
  const placed = (termo?.imgs ?? []).filter((im) => times[im.id] !== null && times[im.id] !== undefined).sort((a, b) => times[a.id]! - times[b.id]!);
  const marks = placed.map((im) => ({ t: times[im.id]!, label: im.label }));

  const integ = useMemo(() => {
    if (!emg || !termo || placed.length < 2) return null;
    const { sig, res } = emg, chs = res.proc.map((p) => p.name);
    const refT = times[termo.ref.id] ?? times[placed[0].id]!;
    const idx = (t: number) => Math.max(0, Math.min(res.proc[0].y.length, Math.round((t - sig.t0) * sig.fs)));
    const iemg = (ch: number, a: number, b: number) => { let s = 0; const y = res.proc[ch].y; for (let i = idx(a); i < idx(b); i++) s += Math.abs(y[i]); return s / sig.fs; };
    const rmsPct = (ch: number, a: number, b: number) => {
      const r = res.proc[ch].rms; let s = 0, n = 0;
      for (let i = 0; i < r.t.length; i++) if (r.t[i] >= a && r.t[i] < b) { s += r.v[i]; n++; }
      return n ? (100 * s) / n / res.refs[chs[ch]].value : NaN;
    };
    const rows = placed.map((im, k) => {
      const t = times[im.id]!, prev = k ? times[placed[k - 1].id]! : null;
      const stages = prev === null ? [] : emg.segs.filter((g: Segment) => g.b > prev && g.a < t).map((g) => g.label);
      return {
        im, t, prev, stages,
        delta: Object.fromEntries(termo.rois.map((r) => { const a = termo.stats[im.id]?.[r], b = termo.stats[termo.ref.id]?.[r]; return [r, a && b ? a.mean - b.mean : null]; })),
        mean: Object.fromEntries(termo.rois.map((r) => [r, termo.stats[im.id]?.[r]?.mean ?? null])),
        interval: Object.fromEntries(chs.map((c, ci) => [c, prev === null ? null : { pct: rmsPct(ci, prev, t), iemg: iemg(ci, prev, t) }])),
        cum: Object.fromEntries(chs.map((c, ci) => [c, t >= refT ? iemg(ci, refT, t) : -iemg(ci, t, refT)])),
      };
    });
    // Asociación: iEMG acumulada desde la referencia vs ΔT, imágenes posteriores a la referencia
    const after = rows.filter((r) => r.t >= refT);
    const assoc = termo.rois.flatMap((roi) => chs.map((c) => {
      const pts = after.filter((r) => r.delta[roi] !== null);
      const x = pts.map((r) => r.cum[c]), y = pts.map((r) => r.delta[roi]!);
      return { roi, ch: c, n: pts.length, r: pearson(x, y), rho: spearman(x, y) };
    }));
    // Serie de RMS (% de la referencia) para la gráfica, ~1 punto por ventana
    const R = res.proc[0].rms, stepK = Math.max(1, Math.floor(R.t.length / 1500));
    const rmsSeries = Array.from({ length: Math.ceil(R.t.length / stepK) }, (_, k) => {
      const i = k * stepK;
      return { t: R.t[i], ...Object.fromEntries(res.proc.map((p, ci) => [p.name, (100 * p.rms.v[i]) / res.refs[chs[ci]].value])) };
    });
    return { rows, assoc, rmsSeries, chs, refT, dur: res.proc[0].y.length / sig.fs };
  }, [emg, termo, times]); // eslint-disable-line react-hooks/exhaustive-deps

  const exportCsv = () => {
    if (!integ || !termo) return;
    const head = ["imagen", "t_s", "etapas_desde_anterior", ...termo.rois.flatMap((r) => [`${r}_media_c`, `${r}_delta_c`]), ...integ.chs.flatMap((c) => [`${c}_rms_pct_intervalo`, `${c}_iemg_intervalo_mv_s`, `${c}_iemg_acumulada_mv_s`])];
    const rows = integ.rows.map((r) => [r.im.label, r.t.toFixed(2), `"${r.stages.join(" + ")}"`, ...termo.rois.flatMap((x) => [r.mean[x]?.toFixed(3) ?? "", r.delta[x]?.toFixed(3) ?? ""]),
      ...integ.chs.flatMap((c) => [r.interval[c]?.pct.toFixed(2) ?? "", r.interval[c]?.iemg.toFixed(4) ?? "", r.cum[c].toFixed(4)])].join(","));
    download("emg_vs_temperatura.csv", [head.join(","), ...rows].join("\n"), "text/csv");
  };

  const syncedDomain: [number, number] = [0, integ?.dur ?? 1];
  const bands = (emg?.segs ?? []).filter((g) => ROLE_BAND[g.role]);

  return (
    <>
      <div className="section-head"><span className="label">Paso A</span><h3>Señal EMG</h3><p className="small muted">Sube la señal y, si los tienes, los eventos: las marcas <span className="mono">THERMAL_&lt;nombre&gt;</span> ubican cada termograma en el tiempo.</p></div>
      <EmgTool onOutput={setEmg} marks={marks} initial={initial?.emg} onState={(e) => setSt((c) => ({ ...c, emg: e ?? undefined }))} />
      <div className="section-head"><span className="label">Paso B</span><h3>Termogramas</h3><p className="small muted">Sube las imágenes y dibuja las ROI. El nombre de cada imagen (T1, PRE…) se usa para encontrar su marca de tiempo.</p></div>
      <TermoTool onOutput={setTermo} initial={initial?.termo} onState={(t) => setSt((c) => ({ ...c, termo: t }))} />

      {emg && termo && (
        <Card title="Paso C · Sincronización" subtitle={`Tiempo de cada termograma en la señal EMG (s desde el inicio). ${thermalMarkers.length ? `Se encontraron ${thermalMarkers.length} marcas térmicas en los eventos.` : "Sin marcas térmicas en los eventos: escribe los tiempos (p. ej. con el cronómetro de la sesión)."}`}>
          <table className="data editor">
            <thead><tr><th>Imagen</th><th>Archivo</th><th className="num">Tiempo (s)</th><th>Origen</th></tr></thead>
            <tbody>{termo.imgs.map((im) => (
              <tr key={im.id}>
                <td><strong>{im.label}</strong>{im.id === termo.ref.id && <span className="muted small"> · referencia</span>}</td>
                <td className="mono small muted">{im.file}</td>
                <td className="num"><input type="number" step="0.1" aria-label={`Tiempo de ${im.label}`} value={times[im.id] ?? ""} placeholder="—"
                  onChange={(e) => setManual({ ...manual, [im.id]: e.target.value === "" ? null : Number(e.target.value) })} /></td>
                <td className="small muted">{manual[im.id] !== undefined ? <>a mano · <button className="link-btn" onClick={() => { const m = { ...manual }; delete m[im.id]; setManual(m); }}>usar marca</button></> : times[im.id] !== null ? "marca de eventos" : <span className="warn-text">sin tiempo</span>}</td>
              </tr>
            ))}</tbody>
          </table>
          {thermalMarkers.length > 0 && thermalMarkers.length === termo.imgs.length && placed.length < termo.imgs.length && (
            <button className="btn" onClick={() => setManual(Object.fromEntries(termo.imgs.map((im, k) => [im.id, thermalMarkers[k].t])))}>Asignar por orden ({thermalMarkers.map((m) => m.label.replace("THERMAL_", "")).join(", ")})</button>
          )}
          {placed.length < 2 && <p className="warn-text small">Hacen falta al menos dos imágenes con tiempo para el análisis integrado.</p>}
        </Card>
      )}

      {integ && termo && emg && (
        <>
          <Card title="Línea de tiempo común" subtitle={`Arriba: RMS de cada músculo (% de su referencia). Abajo: ΔT de cada ROI respecto a ${termo.ref.label}. Las líneas verticales son los termogramas; las bandas, las etapas.`}>
            <Legend items={integ.chs.map((c) => ({ name: c, color: emg.colors[c], kind: "line" as const }))} />
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={integ.rmsSeries} syncId="comb" margin={{ top: 24, right: 24, bottom: 0, left: 0 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="t" type="number" domain={syncedDomain} {...AXIS} tickFormatter={(v) => `${Math.round(v)}`} unit=" s" />
                <YAxis {...AXIS} width={72} tickFormatter={(v) => `${Math.round(v)} %`} />
                {bands.map((g, i) => <ReferenceArea key={i} x1={g.a} x2={g.b} fill={ROLE_BAND[g.role]} fillOpacity={1} ifOverflow="hidden" />)}
                {integ.rows.map((r) => <ReferenceLine key={r.im.id} x={r.t} stroke="var(--ink)" strokeDasharray="3 3" label={{ value: r.im.label, position: "top", fontSize: 11, fill: "var(--ink)" }} />)}
                <Tooltip cursor={{ stroke: "var(--axis)" }} content={({ active, payload, label }) => active && payload?.length ?
                  <Tip title={`${fmt(Number(label), 1)} s`} rows={payload.map((p) => ({ name: String(p.dataKey), color: String(p.stroke), value: fmt(p.value as number, 1, " %") }))} /> : null} />
                {integ.chs.map((c) => <Line key={c} dataKey={c} stroke={emg.colors[c]} strokeWidth={1.5} dot={false} isAnimationActive={false} />)}
              </LineChart>
            </ResponsiveContainer>
            <Legend items={termo.rois.map((r) => ({ name: r, color: termo.colors[r], kind: "line" as const }))} />
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={integ.rows.map((r) => ({ t: r.t, label: r.im.label, ...r.delta }))} syncId="comb" margin={{ top: 12, right: 24, bottom: 8, left: 0 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="t" type="number" domain={syncedDomain} {...AXIS} tickFormatter={(v) => `${Math.round(v)}`} unit=" s" />
                <YAxis {...AXIS} width={72} domain={["auto", "auto"]} tickFormatter={(v) => `${fmt(v, 2)} °C`} />
                <ReferenceLine y={0} stroke="var(--axis)" />
                {bands.map((g, i) => <ReferenceArea key={i} x1={g.a} x2={g.b} fill={ROLE_BAND[g.role]} fillOpacity={1} ifOverflow="hidden" />)}
                <Tooltip cursor={{ stroke: "var(--axis)" }} content={({ active, payload }) => active && payload?.length ?
                  <Tip title={`${(payload[0].payload as { label: string }).label} · ${fmt((payload[0].payload as { t: number }).t, 1)} s`} rows={payload.map((p) => ({ name: String(p.dataKey), color: String(p.stroke), value: signed(p.value as number, 2, " °C") }))} /> : null} />
                {termo.rois.map((r) => <Line key={r} dataKey={r} stroke={termo.colors[r]} strokeWidth={2} dot={{ r: 4, strokeWidth: 2, stroke: "var(--surface)", fill: termo.colors[r] }} isAnimationActive={false} connectNulls />)}
              </LineChart>
            </ResponsiveContainer>
            <p className="small muted">Los colores de cada gráfica tienen su propia leyenda: arriba son músculos y abajo regiones de la piel.</p>
          </Card>

          <Card title="EMG entre termogramas y temperatura" subtitle="Para cada termograma: las etapas y la actividad muscular desde el termograma anterior, y el cambio de temperatura de cada ROI.">
            <div className="row-between"><span /><button className="btn" onClick={exportCsv}>Descargar CSV</button></div>
            <div className="scroll-x">
              <table className="data">
                <thead><tr><th>Imagen</th><th className="num">t (s)</th><th>Etapas desde la anterior</th>
                  {termo.rois.map((r) => <th key={r} className="num">ΔT {r}</th>)}
                  {integ.chs.map((c) => <th key={c} className="num">{c} RMS %</th>)}
                  {integ.chs.map((c) => <th key={`i${c}`} className="num">{c} iEMG acum.</th>)}
                </tr></thead>
                <tbody>{integ.rows.map((r) => (
                  <tr key={r.im.id}>
                    <td>{r.im.label}</td><td className="num">{fmt(r.t, 1)}</td><td className="small">{r.stages.join(" + ") || (r.prev === null ? "—" : "sin etapa marcada")}</td>
                    {termo.rois.map((x) => <td key={x} className="num">{r.im.id === termo.ref.id ? "ref." : signed(r.delta[x])}</td>)}
                    {integ.chs.map((c) => <td key={c} className="num">{fmt(r.interval[c]?.pct, 1)}</td>)}
                    {integ.chs.map((c) => <td key={`i${c}`} className="num">{fmt(r.cum[c], 2)}</td>)}
                  </tr>
                ))}</tbody>
              </table>
            </div>
            <p className="small muted">RMS %: RMS medio en el intervalo desde el termograma anterior, como % de la referencia de normalización. iEMG acum.: integral de la señal rectificada desde {termo.ref.label} (mV·s; negativa antes de la referencia).</p>
          </Card>

          <Card title="¿La temperatura sigue a la actividad muscular?" subtitle={`Correlación entre la iEMG acumulada desde ${termo.ref.label} y el ΔT de cada ROI, con los termogramas posteriores a la referencia.`}>
            <table className="data">
              <thead><tr><th>ROI</th><th>Músculo</th><th className="num">n</th><th className="num">Pearson r</th><th className="num">Spearman ρ</th><th>Lectura</th></tr></thead>
              <tbody>{integ.assoc.map((a) => (
                <tr key={`${a.roi}-${a.ch}`}>
                  <td>{a.roi}</td><td>{a.ch}</td><td className="num">{a.n}</td><td className="num">{fmt(a.r, 2)}</td><td className="num">{fmt(a.rho, 2)}</td>
                  <td className="small">{a.n < 4 ? "muy pocas imágenes" : !Number.isFinite(a.rho) ? "—" : Math.abs(a.rho) < 0.4 ? "sin relación clara" : a.rho > 0 ? "sube con la actividad" : "baja con la actividad"}</td>
                </tr>
              ))}</tbody>
            </table>
            <TableView head={["ROI", "Músculo", "n", "r", "ρ"]} numeric={[2, 3, 4]} rows={integ.assoc.map((a) => [a.roi, a.ch, a.n, fmt(a.r, 2), fmt(a.rho, 2)])} />
            <p className="small muted">Con pocas imágenes (n &lt; 8) la correlación es solo descriptiva: no permite concluir causalidad ni es estadísticamente sólida. La piel también cambia por el ambiente, la postura y la sudoración.</p>
          </Card>
        </>
      )}
    </>
  );
}
