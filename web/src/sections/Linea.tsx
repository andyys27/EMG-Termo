import { useState } from "react";
import type { Session, Stage } from "../types";
import { Card, fmt, muscleColors } from "../components/ui";

const FILL: Record<string, string> = { task: "var(--s1)", mvc: "var(--s3)", rest: "var(--surface-2)", pause: "var(--surface-2)", recovery: "var(--surface-2)", other: "var(--surface-2)" };
/** Rol de la etapa: del JSON o, en exportaciones anteriores, por el nombre del protocolo v2.0. */
export const roleOf = (st: Stage) => st.role ?? (st.id.startsWith("SERIE") ? "task" : ({ REST: "rest", MVC: "mvc", PAUSA: "pause", RECOVERY: "recovery" } as Record<string, Stage["role"]>)[st.id.split("#")[0]] ?? "other");

export default function Linea({ s }: { s: Session }) {
  const MUSCLE_COLOR = muscleColors(s);
  const [sel, setSel] = useState<Stage>(s.stages.find((x) => roleOf(x) === "task") || s.stages[0]);
  const t0 = 0;
  const t1 = Math.max(s.qc.duration_s, ...s.stages.map((x) => x.t1));
  const W = 1000, L = 10, R = 10, H = 110, barY = 40, barH = 30;
  const x = (t: number) => L + ((t - t0) / (t1 - t0)) * (W - L - R);
  const ticks = Array.from({ length: Math.floor(t1 / 30) + 1 }, (_, i) => i * 30);
  const role = (id: string) => roleOf(s.stages.find((x) => x.id === id)!);
  const fill = (id: string) => FILL[role(id) ?? "other"];
  const dark = (id: string) => role(id) === "task" || role(id) === "mvc";
  return (
    <section className="block" id="linea">
      <h2>Línea de tiempo del protocolo</h2>
      <p className="lead">Etapas del registro EMG continuo{s.thermal.moments.length ? ` y los ${s.thermal.moments.length} termogramas (${s.thermal.moments[0].id}–${s.thermal.moments.at(-1)!.id})` : ""}. Selecciona una etapa para ver su actividad.</p>
      <Card title="Secuencia de la sesión" subtitle="Tiempo desde el inicio del registro EMG (s)">
        <div className="scroll-x"><svg className="timeline" viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Línea de tiempo de etapas y termogramas">
          {ticks.map((t) => (
            <g key={t}>
              <line x1={x(t)} x2={x(t)} y1={barY + barH + 4} y2={barY + barH + 8} stroke="var(--axis)" />
              <text x={x(t)} y={H - 6} fontSize={12} textAnchor="middle" fill="var(--ink-2)">{t}</text>
            </g>
          ))}
          {s.stages.map((st) => {
            const w = x(st.t1) - x(st.t0);
            const active = st.id === sel.id;
            return (
              <g key={st.id} className="timeline-stage" tabIndex={0} role="button" aria-pressed={active}
                aria-label={`${st.label}, ${fmt(st.t1 - st.t0, 1)} s`}
                onClick={() => setSel(st)} onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && setSel(st)}>
                <title>{`${st.label}: ${fmt(st.t0, 1)}–${fmt(st.t1, 1)} s`}</title>
                <rect x={x(st.t0) + 1} y={barY} width={Math.max(1, w - 2)} height={barH} rx={4} fill={fill(st.id)}
                  stroke={active ? "var(--ink)" : "none"} strokeWidth={2} />
                {w > 34 && (
                  <text x={x(st.t0) + w / 2} y={barY + barH / 2 + 4} fontSize={w > 70 ? 12 : 10.5} textAnchor="middle"
                    fill={dark(st.id) ? "#ffffff" : "var(--ink)"}>{w < 60 ? st.label.replace("Descanso", "Desc.") : st.label}</text>
                )}
              </g>
            );
          })}
          {Object.entries(s.thermal_times).map(([m, t]) => (
            <g key={m}>
              <title>{`${m}: ${fmt(t, 1)} s`}</title>
              <line x1={x(t)} x2={x(t)} y1={18} y2={barY} stroke="var(--ink-2)" />
              <circle cx={x(t)} cy={14} r={4} fill="var(--ink)" stroke="var(--surface)" strokeWidth={2} />
              <text x={x(t)} y={8} fontSize={11} textAnchor="middle" fill="var(--ink-2)"
                dx={m === "T2" ? -9 : m === "T3" ? 9 : 0}>{m}</text>
            </g>
          ))}
        </svg></div>
        <div className="grid2" style={{ marginTop: 8 }}>
          {s.muscles.map((m) => {
            const v = sel.muscles[m];
            return (
              <div className="tile" key={m}>
                <div className="label"><i className="key-rect" style={{ background: MUSCLE_COLOR[m], marginRight: 6 }} />{m} · {sel.label} ({fmt(sel.t1 - sel.t0, 1)} s)</div>
                <div className="value">{fmt(v.rms_mv, 3)} mV</div>
                <div className="hint">{fmt(v.pct, 1)} % de la referencia · MDF {fmt(v.mdf_hz, 1)} Hz · RMS máx. {fmt(v.rms_max_mv, 3)} mV</div>
              </div>
            );
          })}
        </div>
      </Card>
    </section>
  );
}
