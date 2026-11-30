import { CartesianGrid, ComposedChart, LabelList, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, Scatter, ScatterChart, Tooltip, XAxis, YAxis } from "recharts";
import type { Session } from "../types";
import { AXIS, Card, GRID, Legend, ROI_COLOR as ROI_KNOWN, roiColors, roiName, TableView, Tip, fmt, signed } from "../components/ui";
import { legs } from "../answers";

/** Esquema de las ROI sobre unos muslos estilizados (no es la imagen térmica del participante).
 *  Vista anterior: la pierna derecha del participante queda a la izquierda del dibujo. */
function RoiSketch({ rois, evaluated }: { rois: string[]; evaluated: string }) {
  const thigh = (cx: number) => `M${cx - 46},20 L${cx + 46},20 L${cx + 30},190 Q${cx},210 ${cx - 30},190 Z`;
  const evRight = evaluated === "Derecha";
  const ex = evRight ? 85 : 215, cx = evRight ? 215 : 85; // centro del muslo evaluado y del control en el dibujo
  const side = evRight ? -1 : 1; // electrodos del VL en la cara lateral (hacia afuera del dibujo)
  return (
    <svg viewBox="0 0 300 220" width="100%" style={{ maxWidth: 300 }} role="img" aria-label="Esquema de ubicación de las ROI">
      <path d={thigh(85)} fill="var(--surface-2)" stroke="var(--axis)" />
      <path d={thigh(215)} fill="var(--surface-2)" stroke="var(--axis)" />
      <text x={85} y={14} textAnchor="middle" fontSize={11} fill="var(--ink-2)">Derecha{evRight ? " (evaluada)" : " (control)"}</text>
      <text x={215} y={14} textAnchor="middle" fontSize={11} fill="var(--ink-2)">Izquierda{evRight ? " (control)" : " (evaluada)"}</text>
      <rect x={ex + side * 37 - 4} y={50} width={8} height={60} rx={2} fill="var(--ink-2)" opacity={0.5} />
      <text x={ex + side * 37} y={124} fontSize={10} textAnchor="middle" fill="var(--ink-2)">electrodos</text>
      {rois.includes("VL") && <rect x={ex + side * 18 - 12} y={50} width={24} height={60} rx={3} fill={ROI_KNOWN.VL} fillOpacity={0.25} stroke={ROI_KNOWN.VL} strokeWidth={2} />}
      {rois.includes("rodilla") && <rect x={ex - 13} y={150} width={26} height={30} rx={3} fill={ROI_KNOWN.rodilla} fillOpacity={0.25} stroke={ROI_KNOWN.rodilla} strokeWidth={2} />}
      {rois.includes("control") && <rect x={cx - side * 18 - 12} y={50} width={24} height={60} rx={3} fill={ROI_KNOWN.control} fillOpacity={0.25} stroke={ROI_KNOWN.control} strokeWidth={2} />}
    </svg>
  );
}

export default function Termografia({ s }: { s: Session }) {
  const th = s.thermal;
  const lg = legs(s);
  const ROI_COLOR = roiColors(th.rois);
  // ROI de la piel sobre el músculo principal (la que se compara con su EMG)
  const main = th.rois.find((r) => r === s.muscles[0]) ?? th.rois[0];
  const sketch = th.rois.every((r) => r in ROI_KNOWN) && !!s.participant?.evaluated_leg;
  const ext = (vals: number[], pad: number): [number, number] => {
    const v = vals.filter(Number.isFinite); if (!v.length) return [-1, 1];
    return [Math.floor((Math.min(0, ...v) - pad) * 5) / 5, Math.ceil((Math.max(0, ...v) + pad) * 5) / 5];
  };
  const yDom = ext(th.moments.flatMap((mo) => th.rois.map((r) => mo.roi[r].delta)), 0.05);
  const view = s.study?.thermal_view;
  const rows = th.moments.map((mo) => ({ id: mo.id, ...Object.fromEntries(th.rois.map((r) => [r, mo.roi[r].delta])) }));
  const rep = th.repeatability_c;
  const integ = th.integration.filter((x) => x.pct !== null);
  return (
    <section className="block" id="termografia">
      <h2>Termografía</h2>
      <p className="lead">{th.moments.length} termogramas{view ? ` de la ${view}` : ""}, alineados entre sí. Se muestra el cambio de temperatura (ΔT) de cada ROI respecto a {th.reference}; las imágenes térmicas no se publican.</p>
      <div className="grid2">
        <Card title="ΔT por ROI" subtitle={`Cambio de la temperatura media respecto a ${th.reference} (°C). Banda gris: ± ${fmt(rep, 2)} °C, diferencia entre dos capturas en reposo (${th.moments[0]?.id}–${th.moments[1]?.id})`}>
          <Legend items={th.rois.map((r) => ({ name: roiName(r, lg.evaluated), color: ROI_COLOR[r], kind: "line" as const }))} />
          <ResponsiveContainer width="100%" height={250}>
            <ComposedChart data={rows} margin={{ top: 8, right: 16, bottom: 0, left: 0 }}>
              <ReferenceArea y1={-rep} y2={rep} fill="var(--surface-2)" fillOpacity={1} ifOverflow="hidden" />
              <CartesianGrid {...GRID} />
              <XAxis dataKey="id" {...AXIS} />
              <YAxis {...AXIS} width={64} domain={yDom} tickCount={7} tickFormatter={(v) => `${fmt(v, 1)} °C`} />
              <ReferenceLine y={0} stroke="var(--axis)" />
              <Tooltip cursor={{ stroke: "var(--ink-2)", strokeWidth: 1 }} content={({ active, payload, label }) => {
                if (!active || !payload?.length) return null;
                const mo = th.moments.find((x) => x.id === label)!;
                return <Tip title={`${label} · ${mo.when}`} rows={th.rois.map((r) => ({ name: r, value: signed(mo.roi[r].delta, 2, " °C"), color: ROI_COLOR[r] }))} />;
              }} />
              {th.rois.map((r) => (
                <Line key={r} dataKey={r} stroke={ROI_COLOR[r]} strokeWidth={2} isAnimationActive={false}
                  dot={{ r: 4, fill: ROI_COLOR[r], stroke: "var(--surface)", strokeWidth: 2 }}
                  activeDot={{ r: 5, stroke: "var(--surface)", strokeWidth: 2 }} />
              ))}
            </ComposedChart>
          </ResponsiveContainer>
          <TableView head={["Momento", "Cuándo", ...th.rois.flatMap((r) => [`${r} (°C)`, `ΔT ${r}`]), "Corrimiento (px)"]} numeric={[2, 3, 4, 5, 6, 7]}
            rows={th.moments.map((mo) => [mo.id, mo.when, ...th.rois.flatMap((r) => [fmt(mo.roi[r].mean, 2), signed(mo.roi[r].delta, 2)]), `${mo.shift_px[0]}, ${mo.shift_px[1]}`])} />
        </Card>
        <Card title="Regiones de interés" subtitle={sketch ? `Esquema, no a escala. Se evaluó con EMG la pierna ${lg.evaluated.toLowerCase()}; la ${lg.control.toLowerCase()} es el control térmico.` : `${th.rois.length} regiones definidas sobre ${th.reference}; en las demás capturas se desplazan con la alineación.`}>
          {sketch ? <div style={{ display: "flex", justifyContent: "center" }}><RoiSketch rois={th.rois} evaluated={lg.evaluated} /></div>
            : <ul className="obs">{th.rois.map((r) => <li key={r}><i className="key-rect" style={{ background: ROI_COLOR[r] }} /> {roiName(r, lg.evaluated)}</li>)}</ul>}
          {lg.injury && <p className="small muted">Nota del participante: {lg.injury}. Si la pierna de control tiene una lesión o está cubierta, no es un control ideal.</p>}
          <p className="small muted">Los cambios menores a la exactitud absoluta de la cámara (típicamente ±2 °C) se leen como tendencias dentro de la sesión.</p>
        </Card>
      </div>
      <div style={{ marginTop: 16 }}>
        <Card title={`Temperatura sobre ${main} frente a la activación EMG`} subtitle={`ΔT de ${main} en cada momento contra el RMS normalizado de ${s.muscles[0]} en la etapa que acababa de terminar`}>
          <ResponsiveContainer width="100%" height={240}>
            <ScatterChart margin={{ top: 16, right: 24, bottom: 4, left: 0 }}>
              <CartesianGrid {...GRID} vertical />
              <XAxis dataKey="pct" type="number" {...AXIS} domain={[0, (dm: number) => Math.ceil((dm * 1.15) / 5) * 5]} tickFormatter={(v) => `${v} %`}
                label={{ value: `RMS de ${s.muscles[0]} en la etapa previa (% ref.)`, position: "insideBottom", offset: 0, fill: "var(--ink-2)", fontSize: 12 }} height={44} />
              <YAxis dataKey="delta" type="number" {...AXIS} width={64} domain={yDom} tickCount={7} tickFormatter={(v) => `${fmt(v, 1)} °C`} />
              <ReferenceLine y={0} stroke="var(--axis)" />
              <Tooltip cursor={false} content={({ active, payload }) => {
                if (!active || !payload?.length) return null;
                const p = payload[0].payload as (typeof integ)[number];
                return <Tip title={`${p.moment} · después de ${p.stage}`} rows={[
                  { name: `ΔT ${main}`, value: signed(p.delta, 2, " °C"), color: ROI_COLOR[main] },
                  { name: `RMS ${s.muscles[0]}`, value: `${fmt(p.pct, 1)} % · ${fmt(p.rms_mv, 3)} mV`, color: ROI_COLOR[main] }]} />;
              }} />
              <Scatter data={integ} fill={ROI_COLOR[main]} stroke="var(--surface)" strokeWidth={2} isAnimationActive={false}>
                <LabelList dataKey="moment" content={(p) => {
                  // Si otro punto cae casi en el mismo lugar, esta etiqueta va abajo para no encimarse
                  const k = integ.findIndex((x) => x.moment === p.value), me = integ[k];
                  const below = integ.some((o, j) => j > k && Math.abs(o.pct! - me.pct!) < 1.5 && Math.abs(o.delta - me.delta) < 0.06);
                  return (
                    <text x={Number(p.x) + Number(p.width ?? 0) / 2} y={Number(p.y) + (below ? 22 : -6)} textAnchor="middle"
                      fontSize={11} fill="var(--ink-2)">{String(p.value)}</text>
                  );
                }} />
              </Scatter>
            </ScatterChart>
          </ResponsiveContainer>
          <TableView head={["Momento", "Etapa EMG previa", `ΔT ${main} (°C)`, `RMS ${s.muscles[0]} (mV)`, `RMS ${s.muscles[0]} (%)`, "MDF (Hz)"]} numeric={[2, 3, 4, 5]}
            rows={th.integration.map((x) => [x.moment, x.stage ?? "—", signed(x.delta, 2), fmt(x.rms_mv, 4), fmt(x.pct, 1), fmt(x.mdf_hz, 1)])} />
        </Card>
      </div>
    </section>
  );
}
