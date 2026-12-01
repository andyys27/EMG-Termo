import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Scatter, Tooltip, XAxis, YAxis } from "recharts";
import type { Session } from "../types";
import { AXIS, Card, GRID, Legend, SERIES_COLOR, TableView, Tip, fmt, signed, muscleNames } from "../components/ui";

export default function Fatiga({ s }: { s: Session }) {
  const MUSCLE_NAME = muscleNames(s);
  // Eje Y ajustado a los datos de cada músculo (múltiplos de 5 Hz con margen), para que no se vean aplastados en el 0.
  const yDomain = (m: string): [number, number] => {
    const v = s.fatigue[m].flatMap((f) => f.points.map((p) => p.mdf));
    if (!v.length) return [0, 100];
    return [Math.max(0, Math.floor((Math.min(...v) - 3) / 5) * 5), Math.ceil((Math.max(...v) + 3) / 5) * 5];
  };
  const yTicks = (m: string) => { const [a, b] = yDomain(m); const step = b - a > 40 ? 10 : 5; return Array.from({ length: Math.floor((b - a) / step) + 1 }, (_, i) => a + i * step); };
  return (
    <section className="block" id="fatiga">
      <h2>Frecuencia mediana y fatiga</h2>
      <p className="lead">La fatiga se esperaba como una caída de la frecuencia mediana (MDF) de una serie a otra. Cada punto es una repetición válida; la línea es la tendencia dentro de la serie.</p>
      <div className="grid2">
        {s.muscles.map((m) => (
          <Card key={m} title={`${MUSCLE_NAME[m]} (${m})`} subtitle={`MDF media por serie: ${s.fatigue[m].map((f) => `${fmt(f.mean, 1)} Hz`).join(" → ")}`}>
            <Legend items={s.fatigue[m].map((f) => ({ name: `Serie ${f.series}`, color: SERIES_COLOR[String(f.series)] }))} />
            <ResponsiveContainer width="100%" height={280}>
              <ComposedChart margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
                <CartesianGrid {...GRID} />
                <XAxis dataKey="rep" type="number" domain={[1, 20]} ticks={[1, 5, 10, 15, 20]} {...AXIS}
                  label={{ value: "Repetición", position: "insideBottom", offset: 0, fill: "var(--ink-2)", fontSize: 12 }} height={42} />
                <YAxis dataKey="mdf" type="number" domain={yDomain(m)} allowDataOverflow ticks={yTicks(m)} {...AXIS} width={60} tickFormatter={(v) => `${v} Hz`} />
                <Tooltip cursor={false} content={({ active, payload }) => {
                  if (!active || !payload?.length) return null;
                  const p = payload[0].payload as { rep: number; mdf: number; series: number };
                  return <Tip title={`Serie ${p.series}, repetición ${p.rep}`} rows={[{ name: "MDF", value: `${fmt(p.mdf, 1)} Hz`, color: SERIES_COLOR[String(p.series)] }]} />;
                }} />
                {s.fatigue[m].map((f) => (
                  <Scatter key={`p${f.series}`} data={f.points.map((p) => ({ ...p, series: f.series }))} dataKey="mdf"
                    fill={SERIES_COLOR[String(f.series)]} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false} shape="circle" />
                ))}
                {s.fatigue[m].map((f) => {
                  const xs = f.points.map((p) => p.rep);
                  const a = Math.min(...xs), b = Math.max(...xs);
                  return (
                    <Line key={`l${f.series}`} data={[{ rep: a, mdf: f.intercept + f.slope * a }, { rep: b, mdf: f.intercept + f.slope * b }]}
                      dataKey="mdf" stroke={SERIES_COLOR[String(f.series)]} strokeWidth={2} dot={false} activeDot={false} isAnimationActive={false} legendType="none" />
                  );
                })}
              </ComposedChart>
            </ResponsiveContainer>
            <TableView head={["Serie", "MDF media (Hz)", "DE (Hz)", "Pendiente (Hz/rep)", "Repeticiones"]} numeric={[1, 2, 3, 4]}
              rows={s.fatigue[m].map((f) => [`Serie ${f.series}`, fmt(f.mean, 1), fmt(f.sd, 1), signed(f.slope, 2), String(f.points.length)])} />
          </Card>
        ))}
      </div>
    </section>
  );
}
