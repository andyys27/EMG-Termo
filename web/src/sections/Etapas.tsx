import { useState } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Session } from "../types";
import { AXIS, Card, GRID, Legend, Segmented, TableView, Tip, fmt, muscleNames, muscleColors } from "../components/ui";

type Unit = "pct" | "mv";

export default function Etapas({ s }: { s: Session }) {
  const MUSCLE_NAME = muscleNames(s);
  const MUSCLE_COLOR = muscleColors(s);
  const [unit, setUnit] = useState<Unit>("pct");
  const rows = s.stages.map((st) => ({ name: st.label, ...Object.fromEntries(s.muscles.flatMap((m) => [
    [`${m}_pct`, st.muscles[m].pct], [`${m}_mv`, st.muscles[m].rms_mv]])) }));
  const chart = (muscles: string[], key: Unit, height = 260) => (
    <ResponsiveContainer width="100%" height={height}>
      <BarChart data={rows} margin={{ top: 8, right: 8, bottom: 0, left: 0 }} barGap={2} barCategoryGap="28%">
        <CartesianGrid {...GRID} />
        <XAxis dataKey="name" {...AXIS} interval={0} fontSize={11} height={36} />
        <YAxis {...AXIS} width={52} tickFormatter={(v) => (key === "pct" ? `${v} %` : fmt(v, v < 0.1 ? 2 : 1))} />
        <Tooltip cursor={{ fill: "var(--surface-2)" }} content={({ active, payload, label }) =>
          active && payload?.length ? (
            <Tip title={String(label)} rows={payload.map((p) => ({
              name: MUSCLE_NAME[String(p.dataKey).split("_")[0]],
              value: key === "pct" ? fmt(Number(p.value), 1, " %") : fmt(Number(p.value), 3, " mV"),
              color: MUSCLE_COLOR[String(p.dataKey).split("_")[0]] }))} />
          ) : null} />
        {muscles.map((m) => (
          <Bar key={m} dataKey={`${m}_${key}`} fill={MUSCLE_COLOR[m]} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        ))}
      </BarChart>
    </ResponsiveContainer>
  );
  return (
    <section className="block" id="etapas">
      <h2>EMG por etapa</h2>
      <p className="lead">RMS medio en ventanas de 500 ms. En porcentaje, cada músculo está normalizado a la media de sus propios picos, así que los porcentajes no se comparan entre músculos; en mV cada músculo tiene su propia escala.</p>
      <div className="filters">
        <Segmented label="Unidad" value={unit} onChange={setUnit}
          options={[{ value: "pct", label: "% de la referencia" }, { value: "mv", label: "mV" }]} />
      </div>
      {unit === "pct" ? (
        <Card title="RMS normalizado por etapa" subtitle="Porcentaje de la referencia de cada músculo">
          <Legend items={s.muscles.map((m) => ({ name: MUSCLE_NAME[m], color: MUSCLE_COLOR[m] }))} />
          {chart(s.muscles, "pct")}
        </Card>
      ) : (
        <div className="grid2">
          {s.muscles.map((m) => (
            <Card key={m} title={`${MUSCLE_NAME[m]} (${m})`} subtitle="RMS medio en mV (escala nominal)">
              {chart([m], "mv", 240)}
            </Card>
          ))}
        </div>
      )}
      <TableView head={["Etapa", ...s.muscles.flatMap((m) => [`${m} mV`, `${m} %`, `${m} MDF (Hz)`])]} numeric={[1, 2, 3, 4, 5, 6]}
        rows={s.stages.map((st) => [st.label, ...s.muscles.flatMap((m) => [fmt(st.muscles[m].rms_mv, 4), fmt(st.muscles[m].pct, 1), fmt(st.muscles[m].mdf_hz, 1)])])} />
      <p className="small muted">Fuga del canal 1 al canal 2 corregida ({s.crosstalk.mode}, k mediana {fmt(s.crosstalk.k_median, 2)}): correlación entre canales después de la corrección entre {fmt(Math.min(...s.crosstalk.corr_after.map((c) => c.r)), 2)} y {fmt(Math.max(...s.crosstalk.corr_after.map((c) => c.r)), 2)}.</p>
    </section>
  );
}
