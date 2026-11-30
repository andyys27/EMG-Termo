import { useId, type ReactNode } from "react";
import type { Box } from "../types";

/** Color por entidad (no por posición): el VL siempre es azul y el BF siempre naranja. */
export const MUSCLE_COLOR: Record<string, string> = { VL: "var(--s1)", BF: "var(--s2)" };
export const MUSCLE_NAME: Record<string, string> = { VL: "Vasto lateral", BF: "Bíceps femoral" };
export const ROI_COLOR: Record<string, string> = { VL: "var(--s1)", control: "var(--s2)", rodilla: "var(--s3)" };
/** Paleta categórica validada, en orden fijo. */
export const SLOTS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];
type WithMuscles = { muscles: string[]; study?: { muscle_names: Record<string, string> } };
/** Nombre de cada músculo según los datos de la sesión (o su código). */
export const muscleNames = (s: WithMuscles): Record<string, string> =>
  Object.fromEntries(s.muscles.map((m) => [m, s.study?.muscle_names?.[m] ?? MUSCLE_NAME[m] ?? m]));
/** Color de cada músculo por su posición en la sesión (el primero azul, el segundo naranja…). */
export const muscleColors = (s: WithMuscles): Record<string, string> =>
  Object.fromEntries(s.muscles.map((m, i) => [m, MUSCLE_COLOR[m] ?? SLOTS[i % SLOTS.length]]));
/** Color de cada ROI: los nombres conocidos conservan su color; los demás toman el siguiente libre. */
export const roiColors = (rois: string[]): Record<string, string> => {
  const used = new Set(rois.map((r) => ROI_COLOR[r]).filter(Boolean)), free = SLOTS.filter((_, i) => !used.has(`var(--s${i + 1})`));
  let k = 0;
  return Object.fromEntries(rois.map((r) => [r, ROI_COLOR[r] ?? free[k++ % free.length]]));
};
/** Nombre de cada ROI con el lado del cuerpo, según la pierna evaluada del participante. */
export const roiName = (roi: string, evaluated = "Derecha") => {
  const ev = evaluated.toLowerCase(), other = ev === "derecha" ? "izquierda" : "derecha";
  return ({ VL: `VL (pierna ${ev})`, control: `Control (pierna ${other})`, rodilla: `Rodilla ${ev}` } as Record<string, string>)[roi] ?? roi;
};
export const SERIES_COLOR: Record<string, string> = { "1": "var(--ord1)", "2": "var(--ord2)", "3": "var(--ord3)" };
export const PHASE_NAME: Record<string, string> = { inicio: "Inicio", pico: "Pico", recuperacion: "Recuperación" };
export const PHASE_FILL: Record<string, string> = { inicio: "var(--ph-inicio)", pico: "var(--ph-pico)", recuperacion: "var(--ph-rec)" };

export const fmt = (x: number | null | undefined, nd = 2, unit = "") =>
  x === null || x === undefined || !Number.isFinite(x) ? "—" : `${x.toLocaleString("es-MX", { minimumFractionDigits: nd, maximumFractionDigits: nd })}${unit}`;
export const signed = (x: number | null | undefined, nd = 2, unit = "") =>
  x === null || x === undefined ? "—" : `${x > 0 ? "+" : x < 0 ? "−" : ""}${fmt(Math.abs(x), nd)}${unit}`;

export const AXIS = { stroke: "var(--axis)", tick: { fill: "var(--ink-2)", fontSize: 12 }, tickLine: false } as const;
export const GRID = { stroke: "var(--grid)", strokeDasharray: undefined, vertical: false } as const;

export function Card({ title, subtitle, children }: { title: string; subtitle?: ReactNode; children: ReactNode }) {
  return (
    <div className="card">
      <h3>{title}</h3>
      {subtitle && <p className="subtitle">{subtitle}</p>}
      {children}
    </div>
  );
}

export function Segmented<T extends string>({ label, value, options, onChange }: {
  label: string; value: T; options: { value: T; label: string }[]; onChange: (v: T) => void;
}) {
  const id = useId();
  return (
    <span style={{ display: "inline-flex", gap: 8, alignItems: "center" }}>
      <label id={id}>{label}</label>
      <span className="seg" role="group" aria-labelledby={id}>
        {options.map((o) => (
          <button key={o.value} aria-pressed={o.value === value} onClick={() => onChange(o.value)}>{o.label}</button>
        ))}
      </span>
    </span>
  );
}

export function Legend({ items }: { items: { name: string; color: string; kind?: "rect" | "line" }[] }) {
  return (
    <div className="legend">
      {items.map((it) => (
        <span key={it.name}>
          <i className={it.kind === "line" ? "key-line" : "key-rect"} style={{ background: it.color }} />
          {it.name}
        </span>
      ))}
    </div>
  );
}

/** Vista de tabla: todo valor de una gráfica se puede leer sin pasar el cursor. */
export function TableView({ head, rows, numeric = [] }: { head: string[]; rows: (string | number)[][]; numeric?: number[] }) {
  return (
    <details className="table-toggle">
      <summary>Ver tabla</summary>
      <table className="data">
        <thead><tr>{head.map((h, i) => <th key={h} className={numeric.includes(i) ? "num" : ""}>{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>{r.map((c, j) => <td key={j} className={numeric.includes(j) ? "num" : ""}>{c}</td>)}</tr>
          ))}
        </tbody>
      </table>
    </details>
  );
}

type TipRow = { name: string; value: string; color: string };
export function Tip({ title, rows }: { title: string; rows: TipRow[] }) {
  return (
    <div className="tooltip" role="status">
      <div className="title">{title}</div>
      {rows.map((r) => (
        <div className="row" key={r.name}>
          <i className="key-line" style={{ background: r.color }} />
          <strong>{r.value}</strong>
          <span className="name">{r.name}</span>
        </div>
      ))}
    </div>
  );
}

export function StatusBadge({ result }: { result: string }) {
  const r = result.toLowerCase();
  const ok = r.startsWith("se cumple");
  const no = r.startsWith("no se cumple");
  const color = ok ? "var(--good)" : no ? "var(--crit)" : "var(--warn)";
  const icon = ok ? "✓" : no ? "✗" : "~";
  return (
    <span className="badge" title={result}>
      <span className="dot" style={{ background: color }} aria-hidden="true" />
      <span aria-hidden="true">{icon}</span> {result.charAt(0).toUpperCase() + result.slice(1)}
    </span>
  );
}

/** Diagrama de caja horizontal en SVG (Recharts no lo trae). Una fila por categoría y grupo. */
export function BoxPlot({ groups, categories, colors, names, unit, max }: {
  groups: Record<string, Record<string, Box>>; // grupo → categoría → caja
  categories: { key: string; label: string }[];
  colors: Record<string, string>;
  names: Record<string, string>;
  unit: string;
  max: number;
}) {
  const gkeys = Object.keys(groups);
  const rowH = 30, gap = 18, left = 120, right = 24, top = 6, axisH = 28, width = 900;
  const blockH = gkeys.length * rowH + gap;
  const height = top + categories.length * blockH + axisH;
  const x = (v: number) => left + (v / max) * (width - left - right);
  const ticks = Array.from({ length: 5 }, (_, i) => Math.round((max / 4) * i));
  return (
    <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Diagrama de caja por fase">
      {ticks.map((t) => (
        <g key={t}>
          <line x1={x(t)} x2={x(t)} y1={top} y2={height - axisH} stroke="var(--grid)" />
          <text x={x(t)} y={height - 8} textAnchor="middle" fontSize={12} fill="var(--ink-2)">{t}{unit}</text>
        </g>
      ))}
      {categories.map((c, ci) => (
        <g key={c.key} transform={`translate(0 ${top + ci * blockH})`}>
          <text x={0} y={(gkeys.length * rowH) / 2 + 4} fontSize={13} fill="var(--ink)">{c.label}</text>
          {gkeys.map((g, gi) => {
            const b = groups[g][c.key];
            if (!b || !b.n) return null;
            const y = gi * rowH + rowH / 2;
            const tip = `${names[g]} · ${c.label}: mediana ${fmt(b.median, 1)}${unit}, media ${fmt(b.mean, 1)} ± ${fmt(b.sd, 1)}${unit}, n = ${b.n}`;
            return (
              <g key={g} tabIndex={0} aria-label={tip}>
                <title>{tip}</title>
                <rect x={left} y={y - rowH / 2} width={width - left - right} height={rowH} fill="transparent" />
                <line x1={x(b.lo!)} x2={x(b.hi!)} y1={y} y2={y} stroke={colors[g]} strokeWidth={2} strokeLinecap="round" />
                <rect x={x(b.q1!)} y={y - 7} width={Math.max(2, x(b.q3!) - x(b.q1!))} height={14} rx={4}
                  fill={colors[g]} fillOpacity={0.22} stroke={colors[g]} strokeWidth={2} />
                <line x1={x(b.median!)} x2={x(b.median!)} y1={y - 7} y2={y + 7} stroke="var(--ink)" strokeWidth={2} />
                {(b.values || []).filter((v) => v < b.lo! || v > b.hi!).map((v, k) => (
                  <circle key={k} cx={x(v)} cy={y} r={4} fill={colors[g]} stroke="var(--surface)" strokeWidth={2} />
                ))}
              </g>
            );
          })}
        </g>
      ))}
    </svg>
  );
}
