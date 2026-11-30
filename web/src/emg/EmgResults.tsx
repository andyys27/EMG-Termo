import { useMemo, useState } from "react";
import { Bar, BarChart, CartesianGrid, Line, LineChart, ReferenceLine, ResponsiveContainer, Scatter, ComposedChart, Tooltip, XAxis, YAxis } from "recharts";
import { AXIS, Card, GRID, Legend, Segmented, TableView, Tip, fmt } from "../components/ui";
import { download } from "../thermo/types";
import { cciFor, linfit, NORM_LABEL, ROLE_LABEL, type Result, type Segment, type Settings, type Signal } from "./analysis";
import { welch } from "./dsp";

const csvCell = (v: unknown) => (typeof v === "number" ? (Number.isFinite(v) ? (Number.isInteger(v) ? String(v) : v.toPrecision(6)) : "") : v == null ? "" : `"${String(v).replace(/"/g, '""')}"`);
const toCsv = (head: string[], rows: unknown[][]) => [head.join(","), ...rows.map((r) => r.map(csvCell).join(","))].join("\n");

export default function EmgResults({ sig, res, segs, set, colors, onView }: {
  sig: Signal; res: Result; segs: Segment[]; set: Settings; colors: Record<string, string>; onView: (v: [number, number]) => void;
}) {
  const all = res.proc.map((p) => p.name);
  // Canales visibles en las gráficas: hasta 8 y nunca dos con el mismo color (el color sigue al canal)
  const [shown, setShown] = useState<string[]>(() => all.slice(0, 8));
  const chs = all.filter((c) => shown.includes(c));
  const toggle = (c: string) => setShown((cur) => {
    if (cur.includes(c)) return cur.length > 1 ? cur.filter((x) => x !== c) : cur;
    const keep = cur.filter((x) => colors[x] !== colors[c]);
    return all.filter((x) => x === c || keep.includes(x));
  });
  const [repMetric, setRepMetric] = useState<"pct" | "rmsMax" | "iemg">("pct");
  const [specSeg, setSpecSeg] = useState(-1);
  const [pair, setPair] = useState<[number, number]>([0, 1]);
  const cci = useMemo(() => cciFor(sig, res, pair[0], pair[1]), [sig, res, pair]);

  // Una fila por repetición, columnas por canal
  const repSeq = useMemo(() => res.reps.map((r, i) => {
    const row: Record<string, number | string> = { n: i + 1, label: `${r.segLabel} · ${r.k}`, t: (r.peak / 60) };
    for (const x of res.repRows.filter((x) => x.rep === r)) {
      row[`pct_${x.ch}`] = x.pct; row[`rmsMax_${x.ch}`] = x.rmsMax; row[`iemg_${x.ch}`] = x.iemg; row[`mdf_${x.ch}`] = x.mdf;
    }
    const c = cci.find((c) => c.rep === r); if (c) row.cci = c.value;
    return row;
  }), [res, cci]);
  const fits = Object.fromEntries(chs.map((ch) => {
    const pts = res.repRows.filter((x) => x.ch === ch && Number.isFinite(x.mdf));
    return [ch, { byRep: linfit(pts.map((_, i) => i + 1), pts.map((x) => x.mdf)), byMin: linfit(pts.map((x) => x.rep.peak / 60), pts.map((x) => x.mdf)) }];
  }));
  const repLabel = (n: number) => String(repSeq[n - 1]?.label ?? n);
  const unit = repMetric === "pct" ? " %" : repMetric === "rmsMax" ? " mV" : " mV·s";
  const legend = chs.length > 1 && <Legend items={chs.map((c) => ({ name: c, color: colors[c], kind: "line" as const }))} />;

  // Espectro de la etapa elegida (o de toda la grabación)
  const spec = useMemo(() => {
    const g = specSeg >= 0 ? segs[specSeg] : null;
    const ia = g ? Math.round((g.a - sig.t0) * sig.fs) : 0, ib = g ? Math.round((g.b - sig.t0) * sig.fs) : res.proc[0].y.length;
    const per = res.proc.map((p) => { const w = welch(p.y.subarray(Math.max(0, ia), ib), sig.fs, 1024); const mx = Math.max(...w.p); return { ch: p.name, f: w.f, p: w.p.map((v) => (100 * v) / (mx || 1)) }; });
    const fmax = Math.min(set.filter.high * 1.3, sig.fs / 2);
    return per[0].f.reduce<Record<string, number>[]>((acc, f, k) => (f <= fmax ? [...acc, { f, ...Object.fromEntries(per.map((x) => [x.ch, x.p[k]])) }] : acc), []);
  }, [specSeg, segs, sig, res.proc, set.filter.high]);
  const specMdf = specSeg >= 0 ? res.segRows.filter((r) => r.seg === segs[specSeg]) : null;

  const statusCount = (ch: string) => {
    const rr = res.repRows.filter((x) => x.ch === ch), c: Record<string, number> = {};
    for (const x of rr) c[x.onsetStatus] = (c[x.onsetStatus] ?? 0) + 1;
    const lat = rr.filter((x) => x.onset !== null).map((x) => (x.onset! - x.rep.a) * 1000);
    return { c, n: rr.length, lat: lat.length ? lat.reduce((a, b) => a + b, 0) / lat.length : NaN, nLat: lat.length };
  };

  const exportAll = () => {
    download("emg_repeticiones.csv", toCsv(["etapa", "rep", "inicio_s", "fin_s", "pico_s", "canal", "rms_medio_mv", "rms_max_mv", "pct_ref", "mdf_hz", "mnf_hz", "iemg_mv_s", "inicio_activacion_s", "estado_inicio"],
      res.repRows.map((x) => [x.rep.segLabel, x.rep.k, x.rep.a, x.rep.b, x.rep.peak, x.ch, x.rmsMean, x.rmsMax, x.pct, x.mdf, x.mnf, x.iemg, x.onset, x.onsetStatus])), "text/csv");
    if (res.segRows.length) download("emg_etapas.csv", toCsv(["etapa", "rol", "inicio_s", "fin_s", "canal", "rms_medio_mv", "rms_max_mv", "pct_ref", "mdf_hz", "mnf_hz", "iemg_mv_s"],
      res.segRows.map((x) => [x.seg.label, x.seg.role, x.seg.a, x.seg.b, x.ch, x.rmsMean, x.rmsMax, x.pct, x.mdf, x.mnf, x.iemg])), "text/csv");
  };
  const exportEnv = () => {
    const step = Math.max(1, Math.round(sig.fs / 100)), rows: unknown[][] = [];
    for (let i = 0; i < res.proc[0].env.length; i += step) rows.push([sig.t0 + i / sig.fs, ...res.proc.map((p) => p.env[i])]);
    download("emg_envolvente_100hz.csv", toCsv(["t_s", ...chs.map((c) => `${c}_env_mv`)], rows), "text/csv");
  };

  return (
    <>
      {all.length > 1 && (
        <div className="card chan-picker">
          <span className="small muted">Canales en las gráficas{all.length > 8 ? " (máximo 8 a la vez; los que comparten color se alternan)" : ""}:</span>
          <div className="btn-row">{all.map((c) => (
            <button key={c} className={`btn chip-btn ${shown.includes(c) ? "on" : ""}`} aria-pressed={shown.includes(c)} onClick={() => toggle(c)}>
              <i className="key-rect" style={{ background: colors[c] }} /> {c}
            </button>
          ))}</div>
        </div>
      )}
      {res.warnings.length > 0 && <div className="callout">{res.warnings.map((w) => <p key={w} className="small">{w}</p>)}</div>}

      <Card title="4 · Resumen por etapa" subtitle={`Referencia de normalización: ${chs.map((c) => `${c} ${fmt(res.refs[c].value, 3)} mV (${NORM_LABEL[res.refs[c].method]})`).join(" · ")}.`}>
        <div className="row-between">
          <span className="small muted">{res.reps.length} repeticiones detectadas{res.reps.length ? ` en ${new Set(res.reps.map((r) => r.segLabel)).size} etapa(s)` : ""}.</span>
          <div className="btn-row"><button className="btn" onClick={exportAll}>Descargar CSV</button><button className="btn" onClick={exportEnv}>Envolvente (100 Hz)</button></div>
        </div>
        {res.segRows.length ? (
          <div className="scroll-x">
            <table className="data">
              <thead><tr><th>Etapa</th><th>Rol</th><th>Canal</th><th className="num">RMS medio (mV)</th><th className="num">RMS máx. (mV)</th><th className="num">% ref.</th><th className="num">MDF (Hz)</th><th className="num">MNF (Hz)</th><th className="num">iEMG (mV·s)</th></tr></thead>
              <tbody>{res.segRows.filter((r) => chs.includes(r.ch)).map((r, i) => (
                <tr key={i}>
                  <td>{r.ch === chs[0] ? <button className="link-btn" onClick={() => onView([r.seg.a, r.seg.b])}>{r.seg.label}</button> : ""}</td>
                  <td className="muted small">{r.ch === chs[0] ? ROLE_LABEL[r.seg.role] : ""}</td>
                  <td><i className="key-rect" style={{ background: colors[r.ch] }} /> {r.ch}</td>
                  <td className="num">{fmt(r.rmsMean, 3)}</td><td className="num">{fmt(r.rmsMax, 3)}</td><td className="num">{fmt(r.pct, 1)}</td>
                  <td className="num">{fmt(r.mdf, 1)}</td><td className="num">{fmt(r.mnf, 1)}</td><td className="num">{fmt(r.iemg, 2)}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="small muted">Marca etapas para ver su resumen.</p>}
        <p className="small muted">MDF y MNF: frecuencia mediana y media del espectro (Welch); bajan con la fatiga. iEMG: integral de la señal rectificada.</p>
      </Card>

      {res.reps.length > 0 && (
        <div className="grid2 cols">
          <Card title="Activación por repetición" subtitle={repMetric === "pct" ? `RMS máximo de cada repetición como ${NORM_LABEL[res.refs[chs[0]].method]}.` : repMetric === "rmsMax" ? "RMS máximo de cada repetición (mV)." : "Integral de la señal rectificada en cada repetición (mV·s)."}>
            <Segmented label="Métrica" value={repMetric} onChange={setRepMetric} options={[{ value: "pct", label: "% ref." }, { value: "rmsMax", label: "RMS (mV)" }, { value: "iemg", label: "iEMG" }]} />
            {legend}
            <ResponsiveContainer width="100%" height={260}>
              <LineChart data={repSeq} margin={{ top: 12, right: 16, bottom: 8, left: 0 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="n" {...AXIS} label={{ value: "Repetición", position: "insideBottomRight", offset: -4, fontSize: 11, fill: "var(--ink-2)" }} />
                <YAxis {...AXIS} width={56} tickFormatter={(v) => fmt(v, repMetric === "pct" ? 0 : 2)} />
                {repMetric === "pct" && <ReferenceLine y={100} stroke="var(--axis)" strokeDasharray="4 3" />}
                <Tooltip cursor={{ stroke: "var(--axis)" }} content={({ active, payload, label }) => active && payload?.length ?
                  <Tip title={repLabel(Number(label))} rows={payload.map((p) => ({ name: String(p.name), color: String(p.stroke), value: fmt(p.value as number, repMetric === "pct" ? 1 : 3, unit) }))} /> : null} />
                {chs.map((c) => <Line key={c} name={c} dataKey={`${repMetric}_${c}`} stroke={colors[c]} strokeWidth={2} dot={{ r: 3, strokeWidth: 2, stroke: "var(--surface)", fill: colors[c] }} isAnimationActive={false} />)}
              </LineChart>
            </ResponsiveContainer>
          </Card>

          <Card title="Fatiga: frecuencia mediana" subtitle="MDF de cada repetición y su recta de tendencia. Una pendiente negativa sostenida indica fatiga.">
            {legend}
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={repSeq.map((r) => ({ ...r, ...Object.fromEntries(chs.map((c) => [`fit_${c}`, fits[c].byRep ? fits[c].byRep!.intercept + fits[c].byRep!.slope * (r.n as number) : null])) }))} margin={{ top: 12, right: 16, bottom: 8, left: 0 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="n" type="number" domain={[1, "dataMax"]} {...AXIS} />
                <YAxis {...AXIS} width={56} domain={["auto", "auto"]} tickFormatter={(v) => fmt(v, 0)} unit=" Hz" />
                <Tooltip cursor={{ stroke: "var(--axis)" }} content={({ active, payload, label }) => active && payload?.length ?
                  <Tip title={repLabel(Number(label))} rows={payload.filter((p) => String(p.dataKey).startsWith("mdf_")).map((p) => ({ name: String(p.name), color: String(p.fill ?? p.stroke), value: fmt(p.value as number, 1, " Hz") }))} /> : null} />
                {chs.map((c) => <Scatter key={c} name={c} dataKey={`mdf_${c}`} fill={colors[c]} isAnimationActive={false} />)}
                {chs.map((c) => <Line key={`f${c}`} name={`${c} tendencia`} dataKey={`fit_${c}`} stroke={colors[c]} strokeWidth={2} dot={false} isAnimationActive={false} legendType="none" />)}
              </ComposedChart>
            </ResponsiveContainer>
            <table className="data">
              <thead><tr><th>Canal</th><th className="num">Pendiente (Hz/rep.)</th><th className="num">Pendiente (Hz/min)</th><th className="num">r</th></tr></thead>
              <tbody>{chs.map((c) => <tr key={c}><td>{c}</td><td className="num">{fmt(fits[c].byRep?.slope, 3)}</td><td className="num">{fmt(fits[c].byMin?.slope, 2)}</td><td className="num">{fmt(fits[c].byRep?.r, 2)}</td></tr>)}</tbody>
            </table>
          </Card>
        </div>
      )}

      {(res.phases.length > 0 || cci.length > 0) && (
        <div className="grid2 cols">
          {res.phases.length > 0 && (
            <Card title="Fases de la repetición" subtitle={`RMS de cada tercio de la repetición (${NORM_LABEL[res.refs[chs[0]].method]}), media de ${res.phases[0].n} repeticiones.`}>
              {legend}
              <ResponsiveContainer width="100%" height={240}>
                <BarChart data={["Inicio", "Pico", "Recuperación"].map((ph) => ({ ph, ...Object.fromEntries(res.phases.filter((x) => x.phase === ph && chs.includes(x.ch)).map((x) => [x.ch, x.mean])) }))} margin={{ top: 12, right: 16, bottom: 8, left: 0 }} barGap={2}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="ph" {...AXIS} />
                  <YAxis {...AXIS} width={48} tickFormatter={(v) => `${Math.round(v)} %`} />
                  <Tooltip cursor={{ fill: "var(--grid)" }} content={({ active, payload, label }) => active && payload?.length ?
                    <Tip title={String(label)} rows={payload.map((p) => ({ name: String(p.dataKey), color: String(p.fill), value: fmt(p.value as number, 1, " %") }))} /> : null} />
                  {chs.map((c) => <Bar key={c} dataKey={c} fill={colors[c]} radius={[4, 4, 0, 0]} maxBarSize={36} isAnimationActive={false} />)}
                </BarChart>
              </ResponsiveContainer>
              <TableView head={["Canal", "Fase", "Media (%)", "DE", "n"]} numeric={[2, 3, 4]} rows={res.phases.filter((x) => chs.includes(x.ch)).map((x) => [x.ch, x.phase, fmt(x.mean, 1), fmt(x.sd, 1), x.n])} />
            </Card>
          )}
          {cci.length > 0 && (
            <Card title={`Co-contracción ${all[pair[0]]} / ${all[pair[1]]}`} subtitle={`Índice de Falconer y Winter por repetición: 2·∫mín(A,B) / ∫(A+B) con envolventes normalizadas. 0 % = sin solapamiento, 100 % = misma activación. Media ${fmt(cci.reduce((a, b) => a + b.value, 0) / cci.length, 1)} %.`}>
              {all.length > 2 && (
                <div className="form-row">
                  {[0, 1].map((k) => (
                    <label key={k} className="inline-select">{k ? "y" : "Entre"}
                      <select value={pair[k]} onChange={(e) => setPair(k ? [pair[0], Number(e.target.value)] : [Number(e.target.value), pair[1]])}>
                        {all.map((c, i) => <option key={i} value={i} disabled={i === pair[1 - k]}>{c}</option>)}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              <ResponsiveContainer width="100%" height={240}>
                <LineChart data={repSeq} margin={{ top: 12, right: 16, bottom: 8, left: 0 }}>
                  <CartesianGrid {...GRID} />
                  <XAxis dataKey="n" {...AXIS} />
                  <YAxis {...AXIS} width={48} domain={[0, 100]} tickFormatter={(v) => `${v} %`} />
                  <Tooltip cursor={{ stroke: "var(--axis)" }} content={({ active, payload, label }) => active && payload?.length ?
                    <Tip title={repLabel(Number(label))} rows={[{ name: "Co-contracción", color: "var(--ink)", value: fmt(payload[0].value as number, 1, " %") }]} /> : null} />
                  <Line dataKey="cci" stroke="var(--ink)" strokeWidth={2} dot={{ r: 3, strokeWidth: 2, stroke: "var(--surface)", fill: "var(--ink)" }} isAnimationActive={false} />
                </LineChart>
              </ResponsiveContainer>
            </Card>
          )}
        </div>
      )}

      <div className="grid2 cols">
        <Card title="Espectro de frecuencia" subtitle="Densidad espectral (Welch, normalizada al máximo de cada canal). La MDF divide el área en dos mitades iguales.">
          <label className="inline-select">Etapa
            <select value={specSeg} onChange={(e) => setSpecSeg(Number(e.target.value))}>
              <option value={-1}>Toda la grabación</option>{segs.map((g, i) => <option key={i} value={i}>{g.label}</option>)}
            </select>
          </label>
          {legend}
          <ResponsiveContainer width="100%" height={240}>
            <LineChart data={spec} margin={{ top: 12, right: 16, bottom: 8, left: 0 }}>
              <CartesianGrid {...GRID} />
              <XAxis dataKey="f" type="number" domain={[0, "dataMax"]} {...AXIS} tickFormatter={(v) => `${Math.round(v)}`} unit=" Hz" />
              <YAxis {...AXIS} width={48} tickFormatter={(v) => `${Math.round(v)} %`} />
              {specMdf?.map((r) => <ReferenceLine key={r.ch} x={r.mdf} stroke={colors[r.ch]} strokeDasharray="4 3" />)}
              <Tooltip cursor={{ stroke: "var(--axis)" }} content={({ active, payload, label }) => active && payload?.length ?
                <Tip title={`${fmt(Number(label), 0)} Hz`} rows={payload.map((p) => ({ name: String(p.dataKey), color: String(p.stroke), value: fmt(p.value as number, 0, " %") }))} /> : null} />
              {chs.map((c) => <Line key={c} dataKey={c} stroke={colors[c]} strokeWidth={2} dot={false} isAnimationActive={false} />)}
            </LineChart>
          </ResponsiveContainer>
          {specMdf && <p className="small muted">Punteado: MDF de la etapa ({specMdf.map((r) => `${r.ch} ${fmt(r.mdf, 0)} Hz`).join(", ")}).</p>}
        </Card>

        <Card title="Inicio de la activación" subtitle={`Umbral: media + ${set.onsetK}·DE de la envolvente (10 Hz) en reposo, sostenido ${set.onsetMinMs} ms. Latencia desde el inicio de cada repetición.`}>
          <table className="data">
            <thead><tr><th>Canal</th><th className="num">Medible</th><th className="num">Latencia media</th><th className="num">Activo al inicio</th><th className="num">Sin cruce</th></tr></thead>
            <tbody>{chs.map((c) => { const s = statusCount(c); return (
              <tr key={c}><td>{c}</td><td className="num">{s.nLat}/{s.n}</td><td className="num">{fmt(s.lat, 0, " ms")}</td><td className="num">{s.c.activo_al_inicio ?? 0}</td><td className="num">{s.c.sin_cruce ?? 0}</td></tr>
            ); })}</tbody>
          </table>
          <p className="small muted">«Activo al inicio»: el músculo no volvió al reposo entre repeticiones (movimiento continuo), así que no hay un inicio que medir. {!segs.some((g) => g.role === "rest") && "Marca una etapa de reposo para calcularlo."}</p>
        </Card>
      </div>
    </>
  );
}
