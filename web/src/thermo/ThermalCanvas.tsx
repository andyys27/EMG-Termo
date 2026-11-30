import { useEffect, useRef, useState } from "react";
import { colorAt, divergingAt, moveShape, type Matrix, type Shape } from "./core";

/** Paleta categórica validada (orden fijo): la ROI k siempre tiene el color k. */
export const ROI_SLOTS = ["#257de0", "#f47230", "#00b894", "#f2a600", "#ee7fac", "#008a17", "#6a4ce2", "#ec4647"];

export type Tool = "select" | "rect" | "polygon" | "line";
type Pt = [number, number];

/** Termograma con paleta común y ROI superpuestas (desplazadas por la alineación).
 *  Herramientas: rect (arrastrar), polygon (clic por vértice; doble clic o clic en el primero cierra),
 *  line (perfil: arrastrar), select (clic para elegir; arrastrar mueve la forma o un vértice). */
export default function ThermalCanvas({ m, range, shapes, colors, shift = { dx: 0, dy: 0 }, diverging = false, selected = null, tool = "select",
  line, onShape, onChange, onSelect, onLine, onHover, label, markers = [] }: {
  m: Matrix; range: [number, number]; shapes: Shape[]; colors: Record<string, string>; shift?: { dx: number; dy: number }; diverging?: boolean;
  selected?: number | null; tool?: Tool; line?: [Pt, Pt] | null; label: string; markers?: { at: Pt; color: string; kind: "max" | "min" }[];
  onShape?: (s: Shape) => void; onChange?: (i: number, s: Shape) => void; onSelect?: (i: number | null) => void;
  onLine?: (l: [Pt, Pt]) => void; onHover?: (p: { x: number; y: number; t: number } | null) => void;
}) {
  const img = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState<{ a: Pt; b: Pt } | null>(null);
  const [poly, setPoly] = useState<Pt[]>([]);
  const [cursor, setCursor] = useState<Pt | null>(null);
  const [grab, setGrab] = useState<{ i: number; v: number | null; from: Pt; orig: Shape } | null>(null);

  useEffect(() => {
    const c = img.current!;
    c.width = m.w; c.height = m.h;
    const ctx = c.getContext("2d")!;
    const id = ctx.createImageData(m.w, m.h);
    const [lo, hi] = range, span = hi - lo || 1;
    for (let i = 0; i < m.data.length; i++) {
      const v = m.data[i];
      const [r, g, b] = Number.isFinite(v) ? (diverging ? divergingAt((v - lo) / span) : colorAt((v - lo) / span)) : [120, 120, 120];
      id.data[i * 4] = r; id.data[i * 4 + 1] = g; id.data[i * 4 + 2] = b; id.data[i * 4 + 3] = 255;
    }
    ctx.putImageData(id, 0, 0);
  }, [m, range, diverging]);
  useEffect(() => { setPoly([]); setDrag(null); }, [tool]);
  useEffect(() => {
    if (!poly.length) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setPoly([]); };
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [poly.length]);

  const toPx = (e: React.PointerEvent | React.MouseEvent, round = true): Pt => {
    const b = (e.currentTarget as SVGElement).closest("svg")!.getBoundingClientRect();
    const x = ((e.clientX - b.left) / b.width) * m.w, y = ((e.clientY - b.top) / b.height) * m.h;
    const cx = Math.max(0, Math.min(m.w - (round ? 1 : 0), x)), cy = Math.max(0, Math.min(m.h - (round ? 1 : 0), y));
    return round ? [Math.floor(cx), Math.floor(cy)] : [Math.round(cx), Math.round(cy)];
  };
  const sw = Math.max(1, m.w / 300);
  const closePoly = (pts: Pt[]) => {
    if (pts.length >= 3) onShape?.({ name: "", kind: "roi", type: "polygon", points: pts });
    setPoly([]);
  };

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.button !== 0) return;
    (e.currentTarget as Element).setPointerCapture?.(e.pointerId);
    const p = toPx(e, tool !== "rect");
    if (tool === "rect" || tool === "line") setDrag({ a: p, b: p });
    else if (tool === "polygon") {
      if (poly.length >= 3 && Math.hypot(p[0] - poly[0][0], p[1] - poly[0][1]) < 6 * sw) closePoly(poly);
      else setPoly([...poly, p]);
    } else onSelect?.(null);
  };
  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const p = toPx(e), q = toPx(e, false);
    onHover?.({ x: p[0], y: p[1], t: m.data[p[1] * m.w + p[0]] });
    setCursor(q);
    if (drag) setDrag({ ...drag, b: tool === "rect" ? p : q });
    if (grab && onChange) {
      const dx = q[0] - grab.from[0], dy = q[1] - grab.from[1], o = grab.orig;
      if (grab.v !== null && o.type === "polygon") onChange(grab.i, { ...o, points: o.points.map((pt, k) => (k === grab.v ? [pt[0] + dx, pt[1] + dy] : pt)) });
      else onChange(grab.i, moveShape(o, dx, dy));
    }
  };
  const up = () => {
    if (drag) {
      if (tool === "rect") {
        const x = Math.min(drag.a[0], drag.b[0]), y = Math.min(drag.a[1], drag.b[1]);
        const w = Math.abs(drag.b[0] - drag.a[0]) + 1, h = Math.abs(drag.b[1] - drag.a[1]) + 1;
        if (w >= 3 && h >= 3) onShape?.({ name: "", kind: "roi", type: "rect", x, y, w, h });
      } else if (tool === "line" && Math.hypot(drag.b[0] - drag.a[0], drag.b[1] - drag.a[1]) >= 3) onLine?.([drag.a, drag.b]);
    }
    setDrag(null); setGrab(null);
  };

  const pick = (i: number, v: number | null) => (e: React.PointerEvent) => {
    if (tool !== "select") return;
    e.stopPropagation();
    (e.currentTarget as Element).closest("svg")?.setPointerCapture?.(e.pointerId);
    onSelect?.(i);
    if (onChange) setGrab({ i, v, from: toPx(e, false), orig: shapes[i] });
  };

  const rectDraft = drag && tool === "rect" && { x: Math.min(drag.a[0], drag.b[0]), y: Math.min(drag.a[1], drag.b[1]), w: Math.abs(drag.b[0] - drag.a[0]) + 1, h: Math.abs(drag.b[1] - drag.a[1]) + 1 };
  const cur = tool === "select" ? (grab ? "grabbing" : "default") : "crosshair";

  return (
    <div className="thermal-wrap">
      <canvas ref={img} className="thermal-img" aria-hidden="true" />
      <svg viewBox={`0 0 ${m.w} ${m.h}`} className="thermal-overlay" role="img" aria-label={label} style={{ cursor: onShape || onLine ? cur : undefined }}
        onPointerDown={onShape || onLine || onSelect ? down : undefined} onPointerMove={move} onPointerUp={up}
        onPointerLeave={() => { onHover?.(null); setCursor(null); }}
        onDoubleClick={tool === "polygon" ? () => closePoly(poly.slice(0, -1).length >= 3 ? poly.slice(0, -1) : poly) : undefined}>
        <defs>
          <pattern id="hatch" width={sw * 6} height={sw * 6} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
            <line x1="0" y1="0" x2="0" y2={sw * 6} stroke="#ffffff" strokeOpacity={0.7} strokeWidth={sw} />
          </pattern>
        </defs>
        {shapes.map((s0, i) => {
          const s = moveShape(s0, shift.dx, shift.dy);
          const c = s.kind === "exclude" ? "#ffffff" : colors[s.name] ?? "#ffffff";
          const common = {
            fill: s.kind === "exclude" ? "url(#hatch)" : c, fillOpacity: s.kind === "exclude" ? 1 : 0.18, stroke: c,
            strokeWidth: selected === i ? sw * 2.5 : sw * 1.5, strokeDasharray: s.kind === "exclude" ? `${sw * 3} ${sw * 2}` : undefined,
            onPointerDown: onSelect ? pick(i, null) : undefined, style: { cursor: tool === "select" && onSelect ? "move" : undefined },
          };
          const lx = s.type === "rect" ? s.x : Math.min(...s.points.map((p) => p[0])), ly = s.type === "rect" ? s.y : Math.min(...s.points.map((p) => p[1]));
          return (
            <g key={i}>
              {s.type === "rect" ? <rect x={s.x} y={s.y} width={s.w} height={s.h} {...common} />
                : <polygon points={s.points.map((p) => p.join(",")).join(" ")} {...common} />}
              {s.kind === "roi" && <text x={lx + sw * 2} y={ly - sw * 3} fontSize={sw * 11} fill="#ffffff" stroke="#000" strokeWidth={sw * 0.6} paintOrder="stroke" pointerEvents="none">{s.name}</text>}
              {selected === i && s.type === "polygon" && onChange && s.points.map((p, k) => (
                <circle key={k} cx={p[0]} cy={p[1]} r={sw * 3.5} fill="#ffffff" stroke="#000" strokeWidth={sw * 0.8} style={{ cursor: "grab" }} onPointerDown={pick(i, k)} />
              ))}
            </g>
          );
        })}
        {markers.map((mk, k) => (
          <g key={k} pointerEvents="none" transform={`translate(${mk.at[0] + 0.5 + shift.dx} ${mk.at[1] + 0.5 + shift.dy})`}>
            <circle r={sw * 4} fill="none" stroke="#000" strokeWidth={sw * 2.2} />
            <circle r={sw * 4} fill="none" stroke={mk.kind === "max" ? "#ffffff" : mk.color} strokeWidth={sw * 1.2} />
            <text x={sw * 6} y={sw * 4} fontSize={sw * 10} fill="#ffffff" stroke="#000" strokeWidth={sw * 0.6} paintOrder="stroke">{mk.kind === "max" ? "máx" : "mín"}</text>
          </g>
        ))}
        {line && (
          <g pointerEvents="none">
            <line x1={line[0][0] + shift.dx} y1={line[0][1] + shift.dy} x2={line[1][0] + shift.dx} y2={line[1][1] + shift.dy} stroke="#000" strokeWidth={sw * 3} />
            <line x1={line[0][0] + shift.dx} y1={line[0][1] + shift.dy} x2={line[1][0] + shift.dx} y2={line[1][1] + shift.dy} stroke="#ffffff" strokeWidth={sw * 1.5} />
            <text x={line[0][0] + shift.dx - sw * 4} y={line[0][1] + shift.dy - sw * 4} fontSize={sw * 10} fill="#fff" stroke="#000" strokeWidth={sw * 0.6} paintOrder="stroke">A</text>
            <text x={line[1][0] + shift.dx + sw * 3} y={line[1][1] + shift.dy - sw * 4} fontSize={sw * 10} fill="#fff" stroke="#000" strokeWidth={sw * 0.6} paintOrder="stroke">B</text>
          </g>
        )}
        {rectDraft && <rect x={rectDraft.x} y={rectDraft.y} width={rectDraft.w} height={rectDraft.h} fill="none" stroke="#ffffff" strokeWidth={sw * 1.5} strokeDasharray={`${sw * 4} ${sw * 3}`} />}
        {drag && tool === "line" && <line x1={drag.a[0]} y1={drag.a[1]} x2={drag.b[0]} y2={drag.b[1]} stroke="#ffffff" strokeWidth={sw * 1.5} strokeDasharray={`${sw * 4} ${sw * 3}`} />}
        {poly.length > 0 && (
          <g pointerEvents="none">
            <polyline points={[...poly, ...(cursor ? [cursor] : [])].map((p) => p.join(",")).join(" ")} fill="none" stroke="#ffffff" strokeWidth={sw * 1.5} strokeDasharray={`${sw * 4} ${sw * 3}`} />
            {poly.map((p, k) => <circle key={k} cx={p[0]} cy={p[1]} r={sw * (k === 0 ? 4 : 2.5)} fill={k === 0 ? "#ffffff" : "#000"} stroke="#ffffff" strokeWidth={sw} />)}
          </g>
        )}
      </svg>
    </div>
  );
}

/** Barra de la paleta con su rango en °C. */
export function ColorBar({ range, diverging = false, unit = "°C" }: { range: [number, number]; diverging?: boolean; unit?: string }) {
  const stops = Array.from({ length: 11 }, (_, i) => { const [r, g, b] = (diverging ? divergingAt : colorAt)(i / 10); return `rgb(${r},${g},${b}) ${i * 10}%`; });
  const f = (v: number) => `${diverging && v > 0 ? "+" : ""}${v.toFixed(1)} ${unit}`;
  return (
    <div className="colorbar">
      <span className="mono small">{f(range[0])}</span>
      <span className="colorbar-ramp" style={{ background: `linear-gradient(90deg, ${stops.join(",")})` }} />
      <span className="mono small">{f(range[1])}</span>
    </div>
  );
}

/** Imagen RGB tal cual (para calibrar por color), con el rectángulo de la barra editable arrastrando. */
export function RgbCanvas({ img, bar, onBar, label }: { img: ImageData; bar: { x: number; y: number; w: number; h: number }; onBar: (b: { x: number; y: number; w: number; h: number }) => void; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [drag, setDrag] = useState<{ a: Pt; b: Pt } | null>(null);
  useEffect(() => {
    const c = ref.current!;
    c.width = img.width; c.height = img.height;
    c.getContext("2d")!.putImageData(img, 0, 0);
  }, [img]);
  const toPx = (e: React.PointerEvent): Pt => {
    const b = (e.currentTarget as SVGElement).getBoundingClientRect();
    return [Math.max(0, Math.min(img.width - 1, Math.floor(((e.clientX - b.left) / b.width) * img.width))),
      Math.max(0, Math.min(img.height - 1, Math.floor(((e.clientY - b.top) / b.height) * img.height)))];
  };
  const box = drag ? { x: Math.min(drag.a[0], drag.b[0]), y: Math.min(drag.a[1], drag.b[1]), w: Math.abs(drag.b[0] - drag.a[0]) + 1, h: Math.abs(drag.b[1] - drag.a[1]) + 1 } : bar;
  const sw = Math.max(1, img.width / 300);
  return (
    <div className="thermal-wrap">
      <canvas ref={ref} className="thermal-img" aria-hidden="true" />
      <svg viewBox={`0 0 ${img.width} ${img.height}`} className="thermal-overlay" role="img" aria-label={label} style={{ cursor: "crosshair" }}
        onPointerDown={(e) => { (e.currentTarget as Element).setPointerCapture?.(e.pointerId); const p = toPx(e); setDrag({ a: p, b: p }); }}
        onPointerMove={(e) => drag && setDrag({ ...drag, b: toPx(e) })}
        onPointerUp={() => { if (drag && box.w >= 2 && box.h >= 4) onBar(box); setDrag(null); }}>
        <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#000" strokeWidth={sw * 3} />
        <rect x={box.x} y={box.y} width={box.w} height={box.h} fill="none" stroke="#fff" strokeWidth={sw * 1.5} strokeDasharray={`${sw * 4} ${sw * 3}`} />
      </svg>
    </div>
  );
}
