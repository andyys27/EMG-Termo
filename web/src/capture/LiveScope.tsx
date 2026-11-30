import { useEffect, useRef, useState } from "react";
import { api } from "./agent";

type F = { seq: number; flags: number; min: number[]; max: number[]; rms: number[] };
const WINDOW = 800; // tramas de 10 ms = 8 s
const NAMES = ["VL · canal 1", "BF · canal 2"];
const COLORS = ["--s1", "--s2"];

/** Señal en vivo tipo osciloscopio: por cada trama de 10 ms, una línea del mínimo al máximo (mV). */
export default function LiveScope({ active }: { active: boolean }) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const buf = useRef<F[]>([]);
  const [rms, setRms] = useState<number[]>([0, 0]);
  const [conn, setConn] = useState<"off" | "on" | "error">("off");

  useEffect(() => {
    if (!active) return;
    buf.current = [];
    const ws = new WebSocket(api.liveUrl());
    ws.onopen = () => setConn("on");
    ws.onerror = () => setConn("error");
    ws.onclose = () => setConn((c) => (c === "on" ? "off" : c));
    ws.onmessage = (m) => {
      const { frames } = JSON.parse(m.data) as { frames: F[] };
      const b = buf.current;
      b.push(...frames);
      if (b.length > WINDOW) b.splice(0, b.length - WINDOW);
    };
    let raf = 0;
    let lastRms = 0;
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const cv = canvas.current;
      if (!cv) return;
      const dpr = window.devicePixelRatio || 1;
      const w = cv.clientWidth, h = cv.clientHeight;
      if (cv.width !== w * dpr) { cv.width = w * dpr; cv.height = h * dpr; }
      const ctx = cv.getContext("2d")!;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const css = getComputedStyle(cv);
      const b = buf.current;
      const rowH = h / 2;
      for (let c = 0; c < 2; c++) {
        const y0 = c * rowH + rowH / 2;
        let amp = 0.05;
        for (const f of b) amp = Math.max(amp, Math.abs(f.min[c] ?? 0), Math.abs(f.max[c] ?? 0));
        const sy = (rowH / 2 - 10) / amp;
        ctx.strokeStyle = css.getPropertyValue("--grid");
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.moveTo(0, y0); ctx.lineTo(w, y0); ctx.stroke();
        ctx.strokeStyle = css.getPropertyValue(COLORS[c]);
        ctx.lineWidth = Math.max(1, w / WINDOW);
        ctx.beginPath();
        b.forEach((f, i) => {
          const x = w - (b.length - i) * (w / WINDOW);
          ctx.moveTo(x, y0 - (f.max[c] ?? 0) * sy);
          ctx.lineTo(x, y0 - (f.min[c] ?? 0) * sy + 0.5);
        });
        ctx.stroke();
        ctx.fillStyle = css.getPropertyValue("--ink-2");
        ctx.font = "12px ui-monospace, monospace";
        ctx.fillText(`${NAMES[c]}   ±${amp.toFixed(amp < 1 ? 2 : 1)} mV`, 8, c * rowH + 16);
      }
      const now = performance.now();
      if (now - lastRms > 250 && b.length) {
        lastRms = now;
        const last = b.slice(-25);
        setRms([0, 1].map((c) => last.reduce((a, f) => a + (f.rms[c] ?? 0), 0) / last.length));
      }
    };
    raf = requestAnimationFrame(draw);
    return () => { cancelAnimationFrame(raf); ws.close(); };
  }, [active]);

  return (
    <div className="scope">
      <canvas ref={canvas} className="scope-canvas" role="img" aria-label="Señal EMG en vivo de VL y BF" />
      <div className="scope-foot">
        {NAMES.map((n, c) => (
          <span key={n}><i className="key-line" style={{ background: `var(${COLORS[c]})` }} /> RMS {n.split(" ")[0]} <strong>{rms[c].toFixed(3)} mV</strong></span>
        ))}
        <span className="muted">{!active ? "Sin señal: pulsa «Ver señal» o inicia la grabación" : conn === "on" ? "En vivo · últimos 8 s" : conn === "error" ? "Sin conexión con el flujo en vivo" : "Conectando…"}</span>
      </div>
    </div>
  );
}
