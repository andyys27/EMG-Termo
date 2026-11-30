import { useEffect, useRef, useState } from "react";
import type { Rep, Segment } from "./analysis";

export interface Lane { name: string; color: string; y: Float64Array; env?: Float64Array; unit: string }
const ROLE_FILL: Record<string, string> = { rest: "rgba(118,118,118,0.10)", mvc: "rgba(244,114,48,0.12)", task: "rgba(37,125,224,0.10)", pause: "rgba(0,0,0,0.03)", recovery: "rgba(0,184,148,0.10)", other: "rgba(0,0,0,0.05)" };

/** Señal por canal (un carril cada uno, con su escala) dibujada en canvas con mín/máx por píxel, más la
 *  envolvente, las etapas (bandas) y las repeticiones. Arrastrar selecciona un intervalo (`onRange`). */
export default function SignalPlot({ lanes, fs, t0, view, segments, reps = [], marks = [], onRange, height = 130, cursorHint }: {
  lanes: Lane[]; fs: number; t0: number; view: [number, number]; segments: Segment[]; reps?: Rep[]; marks?: { t: number; label: string }[];
  onRange?: (a: number, b: number) => void; height?: number; cursorHint?: string;
}) {
  const ref = useRef<HTMLCanvasElement>(null);
  const wrap = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(800);
  const [drag, setDrag] = useState<[number, number] | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const left = 56, H = lanes.length * height + 24;

  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setW(Math.max(300, Math.floor(e.contentRect.width))));
    ro.observe(wrap.current!);
    return () => ro.disconnect();
  }, []);

  const X = (t: number) => left + ((t - view[0]) / (view[1] - view[0])) * (w - left - 8);
  const T = (x: number) => view[0] + ((x - left) / (w - left - 8)) * (view[1] - view[0]);

  useEffect(() => {
    const c = ref.current!, dpr = window.devicePixelRatio || 1;
    c.width = w * dpr; c.height = H * dpr; c.style.width = `${w}px`; c.style.height = `${H}px`;
    const g = c.getContext("2d")!;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, H);
    const css = getComputedStyle(document.documentElement);
    const ink2 = css.getPropertyValue("--ink-2").trim() || "#767676", grid = css.getPropertyValue("--grid").trim() || "#efefef";
    // Etapas
    for (const s of segments) {
      if (s.b < view[0] || s.a > view[1]) continue;
      g.fillStyle = ROLE_FILL[s.role] ?? ROLE_FILL.other;
      g.fillRect(X(Math.max(s.a, view[0])), 0, X(Math.min(s.b, view[1])) - X(Math.max(s.a, view[0])), H - 24);
      g.fillStyle = ink2; g.font = "11px Inter, system-ui, sans-serif";
      if (X(s.b) - X(s.a) > 40) g.fillText(s.label, X(Math.max(s.a, view[0])) + 4, 12);
    }
    lanes.forEach((ln, li) => {
      const top = li * height + 16, mid = top + (height - 16) / 2, half = (height - 24) / 2;
      // Escala: percentil 99.9 de |y| visible
      const ia = Math.max(0, Math.floor((view[0] - t0) * fs)), ib = Math.min(ln.y.length, Math.ceil((view[1] - t0) * fs));
      const step = Math.max(1, Math.floor((ib - ia) / 20000)), sample: number[] = [];
      for (let i = ia; i < ib; i += step) sample.push(Math.abs(ln.y[i]));
      sample.sort((a, b) => a - b);
      const amp = sample[Math.floor(sample.length * 0.999)] || 1;
      const Y = (v: number) => mid - (v / amp) * half;
      g.strokeStyle = grid; g.beginPath(); g.moveTo(left, mid); g.lineTo(w - 8, mid); g.stroke();
      g.fillStyle = ink2; g.font = "11px Inter, system-ui, sans-serif";
      g.fillText(ln.name, 4, top + 4);
      g.fillText(`±${amp >= 0.1 ? amp.toFixed(2) : amp.toPrecision(2)}`, 4, top + 18);
      g.fillText(ln.unit, 4, top + 31);
      // Señal: mín/máx por columna de píxel
      g.strokeStyle = ln.color; g.globalAlpha = 0.35; g.lineWidth = 1; g.beginPath();
      const px = w - left - 8, per = (ib - ia) / px;
      for (let x = 0; x < px; x++) {
        const a = ia + Math.floor(x * per), b = Math.min(ib, ia + Math.floor((x + 1) * per) + 1);
        let mn = Infinity, mx = -Infinity;
        for (let i = a; i < b; i++) { const v = ln.y[i]; if (v < mn) mn = v; if (v > mx) mx = v; }
        if (mn === Infinity) continue;
        g.moveTo(left + x + 0.5, Y(Math.min(amp, mx))); g.lineTo(left + x + 0.5, Y(Math.max(-amp, mn)));
      }
      g.stroke(); g.globalAlpha = 1;
      // Envolvente (y su espejo, tenue)
      if (ln.env) {
        g.strokeStyle = ln.color; g.lineWidth = 2; g.beginPath();
        for (let x = 0; x < px; x++) { const i = Math.min(ib - 1, ia + Math.floor(x * per)); const yy = Y(Math.min(amp, ln.env[i])); x ? g.lineTo(left + x, yy) : g.moveTo(left + x, yy); }
        g.stroke();
      }
    });
    // Repeticiones: límites punteados y pico
    g.strokeStyle = ink2; g.setLineDash([2, 3]); g.lineWidth = 1;
    for (const r of reps) {
      if (r.b < view[0] || r.a > view[1]) continue;
      g.beginPath(); g.moveTo(X(r.a), 16); g.lineTo(X(r.a), H - 24); g.stroke();
    }
    g.setLineDash([]);
    // Marcas (p. ej. termogramas): línea sólida y etiqueta arriba
    for (const mk of marks) {
      if (mk.t < view[0] || mk.t > view[1]) continue;
      g.strokeStyle = "#262626"; g.lineWidth = 1.5; g.beginPath(); g.moveTo(X(mk.t), 16); g.lineTo(X(mk.t), H - 24); g.stroke();
      g.fillStyle = "#262626"; g.font = "600 11px Inter, system-ui, sans-serif"; g.fillText(mk.label, X(mk.t) + 3, 26);
    }
    // Eje de tiempo
    g.fillStyle = ink2; g.font = "11px Inter, system-ui, sans-serif";
    const span = view[1] - view[0], nice = [0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 30, 60, 120, 300].find((s) => span / s <= 10) ?? 600;
    for (let t = Math.ceil(view[0] / nice) * nice; t <= view[1]; t += nice) {
      g.fillText(`${+t.toFixed(1)} s`, X(t) - 10, H - 6);
      g.strokeStyle = grid; g.beginPath(); g.moveTo(X(t), H - 24); g.lineTo(X(t), H - 20); g.stroke();
    }
  }, [lanes, fs, t0, view, segments, reps, marks, w, H, height]); // eslint-disable-line react-hooks/exhaustive-deps

  const xOf = (e: React.PointerEvent) => e.clientX - (e.currentTarget as HTMLElement).getBoundingClientRect().left;
  return (
    <div ref={wrap} className="signal-wrap" style={{ position: "relative" }}>
      <canvas ref={ref} role="img" aria-label={`Señal de ${lanes.map((l) => l.name).join(", ")} de ${view[0].toFixed(1)} a ${view[1].toFixed(1)} s`} />
      <div className="signal-hit" style={{ left, width: w - left - 8, height: H - 24, cursor: onRange ? "crosshair" : "default" }}
        onPointerDown={(e) => { if (!onRange) return; (e.target as Element).setPointerCapture(e.pointerId); const x = xOf(e) + left; setDrag([x, x]); }}
        onPointerMove={(e) => { const x = xOf(e) + left; setHover(x); if (drag) setDrag([drag[0], x]); }}
        onPointerLeave={() => setHover(null)}
        onPointerUp={() => { if (drag && Math.abs(drag[1] - drag[0]) > 4) { const a = T(Math.min(...drag)), b = T(Math.max(...drag)); onRange?.(Math.max(view[0], a), Math.min(view[1], b)); } setDrag(null); }}>
        {drag && <div className="signal-sel" style={{ left: Math.min(...drag) - left, width: Math.abs(drag[1] - drag[0]) }} />}
        {hover !== null && !drag && <div className="signal-cursor" style={{ left: hover - left }}><span>{T(hover).toFixed(2)} s</span></div>}
      </div>
      {cursorHint && <p className="small muted">{cursorHint}</p>}
    </div>
  );
}
