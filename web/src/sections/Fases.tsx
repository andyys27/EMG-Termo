import { useState } from "react";
import { Area, CartesianGrid, ComposedChart, Line, ReferenceArea, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Session } from "../types";
import { AXIS, BoxPlot, Card, GRID, Legend, PHASE_FILL, PHASE_NAME, Segmented, TableView, Tip, fmt, muscleNames, muscleColors } from "../components/ui";

const BOUNDS: [string, number, number][] = [["inicio", 0, 33.3], ["pico", 33.3, 66.7], ["recuperacion", 66.7, 100]];

export default function Fases({ s }: { s: Session }) {
  const MUSCLE_NAME = muscleNames(s);
  const MUSCLE_COLOR = muscleColors(s);
  const series = ["todas", ...Object.keys(s.phase_box[s.muscles[0]]).filter((k) => k !== "todas")];
  const [ser, setSer] = useState("todas");
  const serLabel = ser === "todas" ? "todas las series" : `serie ${ser}`;
  const cats = s.phases.map((p) => ({ key: p, label: PHASE_NAME[p] }));
  const groups = Object.fromEntries(s.muscles.map((m) => [m, s.phase_box[m][ser]]));
  const max = Math.ceil(Math.max(...s.muscles.flatMap((m) => s.phases.map((p) => s.phase_box[m][ser][p].hi ?? 0))) / 20) * 20;
  const curve = s.pattern[s.muscles[0]][ser].map((pt, i) => ({
    pct: pt.pct,
    ...Object.fromEntries(s.muscles.flatMap((m) => {
      const c = s.pattern[m][ser][i];
      return [[m, c.mean], [`${m}_band`, [Math.max(0, c.mean - c.sd), c.mean + c.sd]], [`${m}_sd`, c.sd]];
    })),
  }));
  return (
    <section className="block" id="fases">
      <h2>Activación por fase de la repetición</h2>
      <p className="lead">Cada repetición se divide en tres fases de igual duración. Solo repeticiones válidas ({s.reps.valid} de {s.reps.total}).</p>
      <div className="filters">
        <Segmented label="Serie" value={ser} onChange={setSer}
          options={series.map((k) => ({ value: k, label: k === "todas" ? "Todas" : `Serie ${k}` }))} />
      </div>
      <div className="grid2">
        <Card title="RMS por fase" subtitle={`Diagrama de caja, % de la referencia, ${serLabel}`}>
          <Legend items={s.muscles.map((m) => ({ name: `${MUSCLE_NAME[m]} (${m})`, color: MUSCLE_COLOR[m] }))} />
          <BoxPlot groups={groups} categories={cats} colors={MUSCLE_COLOR} names={MUSCLE_NAME} unit=" %" max={max} />
          <TableView head={["Fase", ...s.muscles.flatMap((m) => [`${m} media ± DE (%)`, `${m} mediana (%)`, `${m} n`])]} numeric={[1, 2, 3, 4, 5, 6]}
            rows={s.phases.map((p) => [PHASE_NAME[p], ...s.muscles.flatMap((m) => {
              const b = s.phase_box[m][ser][p];
              return [`${fmt(b.mean, 1)} ± ${fmt(b.sd, 1)}`, fmt(b.median, 1), String(b.n)];
            })])} />
        </Card>
        <Card title="Patrón de activación por repetición" subtitle={`Envolvente media ± DE a lo largo de la repetición (0–100 %), ${serLabel}`}>
          <Legend items={[...s.muscles.map((m) => ({ name: `${MUSCLE_NAME[m]} (n = ${s.pattern_n[m][ser]})`, color: MUSCLE_COLOR[m], kind: "line" as const }))]} />
          <ResponsiveContainer width="100%" height={262}>
            <ComposedChart data={curve} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
              {BOUNDS.map(([p, a, b]) => (
                <ReferenceArea key={p} x1={a} x2={b} fill={PHASE_FILL[p]} fillOpacity={1} ifOverflow="hidden"
                  label={{ value: PHASE_NAME[p], position: "insideTop", fill: "var(--ink-2)", fontSize: 11 }} />
              ))}
              <CartesianGrid {...GRID} />
              <XAxis dataKey="pct" type="number" domain={[0, 100]} ticks={[0, 25, 50, 75, 100]} {...AXIS} tickFormatter={(v) => `${v} %`} />
              <YAxis {...AXIS} width={58} tickFormatter={(v) => `${v} %`} />
              <Tooltip cursor={{ stroke: "var(--ink-2)", strokeWidth: 1 }} content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const row = payload[0].payload as Record<string, number>;
                return <Tip title={`${fmt(Number(label), 0)} % de la repetición`} rows={s.muscles.map((m) => ({
                  name: m, value: `${fmt(row[m], 1)} ± ${fmt(row[`${m}_sd`], 1)} %`, color: MUSCLE_COLOR[m] }))} />;
              }} />
              {s.muscles.map((m) => (
                <Area key={`${m}b`} dataKey={`${m}_band`} stroke="none" fill={MUSCLE_COLOR[m]} fillOpacity={0.1} isAnimationActive={false} activeDot={false} />
              ))}
              {s.muscles.map((m) => (
                <Line key={m} dataKey={m} stroke={MUSCLE_COLOR[m]} strokeWidth={2} dot={false} isAnimationActive={false}
                  activeDot={{ r: 4, stroke: "var(--surface)", strokeWidth: 2 }} />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
          <TableView head={["% repetición", ...s.muscles.flatMap((m) => [`${m} media (%)`, `${m} DE (%)`])]} numeric={[0, 1, 2, 3, 4]}
            rows={curve.filter((_, i) => i % 10 === 0).map((r) => [fmt(r.pct, 0), ...s.muscles.flatMap((m) => [fmt((r as Record<string, number>)[m], 1), fmt((r as Record<string, number>)[`${m}_sd`], 1)])])} />
        </Card>
      </div>
      <p className="small muted">
        Valores absolutos en el pico: VL {fmt(s.phase_mv.VL?.pico, 3)} mV, BF {fmt(s.phase_mv.BF?.pico, 3)} mV.
        Latencia de inicio medible solo en {Object.values(s.onset).reduce((a, o) => a + (o.ok || 0), 0)} de {Object.values(s.onset).reduce((a, o) => a + Object.values(o).reduce((x, y) => x + y, 0), 0)} casos: el músculo no se relaja entre repeticiones.
      </p>
    </section>
  );
}
