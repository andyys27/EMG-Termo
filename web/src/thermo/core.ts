/** Análisis térmico en el navegador: misma lógica que host/emgthermo/processing/thermal/ (loader, align,
 *  roi), escrita en TypeScript para que funcione sin agente ni instalación. Los archivos no salen del
 *  navegador. */

export interface Matrix { w: number; h: number; data: Float32Array }
export type Kind = "roi" | "exclude";
export type Shape =
  | { name: string; kind: Kind; type: "rect"; x: number; y: number; w: number; h: number }
  | { name: string; kind: Kind; type: "polygon"; points: [number, number][] };
export interface Stats {
  mean: number; median: number; min: number; max: number; sd: number; p10: number; p90: number; n: number;
  maxAt: [number, number]; minAt: [number, number];
}
export const STAT_LABEL: Record<string, string> = {
  mean: "Media", median: "Mediana", min: "Mínima", max: "Máxima", sd: "DE", p10: "P10", p90: "P90",
};

export class ThermalFormatError extends Error {}

/** CSV de matriz de AnalyzIR/Fotric y similares. Tres variantes, como loader.py:
 *  «;» como separador (coma decimal), punto decimal con «,», o coma decimal y coma separador
 *  («23,2,23,4» = 23.2 y 23.4; siempre un decimal). También tolera tabuladores. */
export function parseMatrixCsv(text: string): Matrix {
  const lines = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  if (!lines.length) throw new ThermalFormatError("archivo vacío");
  const first = lines[0];
  const mode = first.includes("\t") ? "tab" : first.includes(";") ? "semicolon" : first.includes(".") ? "dot" : "pairs";
  const rows: number[][] = [];
  for (const raw of lines) {
    const line = raw.trim().replace(/[,;\t]+$/, "");
    let vals: number[];
    if (mode === "tab") vals = line.split("\t").map((v) => Number(v.replace(",", ".")));
    else if (mode === "semicolon") vals = line.split(";").map((v) => Number(v.replace(",", ".")));
    else if (mode === "dot") vals = line.split(",").map(Number);
    else {
      const p = line.split(",");
      if (p.length % 2) throw new ThermalFormatError("no se pudieron reconstruir los pares entero,decimal");
      vals = [];
      for (let i = 0; i < p.length; i += 2) {
        if (!/^\d$/.test(p[i + 1])) throw new ThermalFormatError("no se pudieron reconstruir los pares entero,decimal");
        vals.push(Number(`${p[i]}.${p[i + 1]}`));
      }
    }
    if (vals.some((v) => Number.isNaN(v))) throw new ThermalFormatError("hay valores que no son números (¿tiene encabezado?)");
    rows.push(vals);
  }
  const w = rows[0].length;
  if (rows.some((r) => r.length !== w)) throw new ThermalFormatError("renglones de distinta longitud");
  if (w < 8 || rows.length < 8) throw new ThermalFormatError("matriz demasiado pequeña");
  const data = new Float32Array(w * rows.length);
  let lo = Infinity, hi = -Infinity;
  rows.forEach((r, y) => r.forEach((v, x) => { data[y * w + x] = v; lo = Math.min(lo, v); hi = Math.max(hi, v); }));
  if (!(lo > -30 && hi < 150)) throw new ThermalFormatError(`temperaturas fuera de rango (${lo.toFixed(1)}–${hi.toFixed(1)} °C)`);
  return { w, h: rows.length, data };
}

/** Matriz → CSV con punto decimal y coma como separador (lo lee read_matrix_csv de Python). */
export function matrixToCsv(m: Matrix, decimals = 2): string {
  const out: string[] = [];
  for (let y = 0; y < m.h; y++) {
    const row: string[] = [];
    for (let x = 0; x < m.w; x++) { const v = m.data[y * m.w + x]; row.push(Number.isFinite(v) ? v.toFixed(decimals) : ""); }
    out.push(row.join(","));
  }
  return out.join("\n");
}

// --- Regiones -----------------------------------------------------------------------------------------

export function moveShape(s: Shape, dx: number, dy: number): Shape {
  return s.type === "rect" ? { ...s, x: s.x + dx, y: s.y + dy } : { ...s, points: s.points.map(([x, y]) => [x + dx, y + dy] as [number, number]) };
}

export function bbox(s: Shape) {
  if (s.type === "rect") return { x0: s.x, y0: s.y, x1: s.x + s.w, y1: s.y + s.h };
  const xs = s.points.map((p) => p[0]), ys = s.points.map((p) => p[1]);
  return { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) };
}

/** ¿El centro del píxel (x, y) cae dentro? Igual que roi_mask de Python (matplotlib contains_points). */
export function contains(s: Shape, x: number, y: number): boolean {
  if (s.type === "rect") return x >= s.x && x < s.x + s.w && y >= s.y && y < s.y + s.h;
  const px = x + 0.5, py = y + 0.5, p = s.points;
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    const [xi, yi] = p[i], [xj, yj] = p[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Índices de píxel de cada ROI desplazada (dx, dy), sin las zonas excluidas. */
export function roiPixels(w: number, h: number, shapes: Shape[], dx = 0, dy = 0): Record<string, Int32Array> {
  const excl = shapes.filter((s) => s.kind === "exclude").map((s) => moveShape(s, dx, dy));
  const out: Record<string, Int32Array> = {};
  for (const s0 of shapes.filter((s) => s.kind === "roi")) {
    const s = moveShape(s0, dx, dy), b = bbox(s), idx: number[] = [];
    for (let y = Math.max(0, Math.floor(b.y0)); y < Math.min(h, Math.ceil(b.y1)); y++)
      for (let x = Math.max(0, Math.floor(b.x0)); x < Math.min(w, Math.ceil(b.x1)); x++)
        if (contains(s, x, y) && !excl.some((e) => contains(e, x, y))) idx.push(y * w + x);
    out[s0.name] = Int32Array.from(idx);
  }
  return out;
}

const quant = (v: Float32Array | number[], q: number) => {
  const p = q * (v.length - 1), k = Math.floor(p);
  return v[k] + (v[Math.min(k + 1, v.length - 1)] - v[k]) * (p - k);
};

export function statsOf(m: Matrix, idx: Int32Array): Stats | null {
  const v: number[] = [];
  let maxI = -1, minI = -1;
  for (const i of idx) {
    const t = m.data[i];
    if (!Number.isFinite(t)) continue;
    v.push(t);
    if (maxI < 0 || t > m.data[maxI]) maxI = i;
    if (minI < 0 || t < m.data[minI]) minI = i;
  }
  if (!v.length) return null;
  const mean = v.reduce((s, t) => s + t, 0) / v.length;
  const sd = v.length > 1 ? Math.sqrt(v.reduce((s, t) => s + (t - mean) ** 2, 0) / (v.length - 1)) : 0;
  const sorted = Float32Array.from(v).sort();
  return { mean, sd, n: v.length, min: sorted[0], max: sorted[sorted.length - 1], median: quant(sorted, 0.5),
    p10: quant(sorted, 0.1), p90: quant(sorted, 0.9), maxAt: [maxI % m.w, Math.floor(maxI / m.w)], minAt: [minI % m.w, Math.floor(minI / m.w)] };
}

export function values(m: Matrix, idx: Int32Array): number[] {
  const v: number[] = [];
  for (const i of idx) if (Number.isFinite(m.data[i])) v.push(m.data[i]);
  return v;
}

/** Histograma con bordes comunes para poder comparar distribuciones. Devuelve % de píxeles por clase. */
export function histogram(vals: number[], lo: number, hi: number, bins: number): number[] {
  const out = new Array(bins).fill(0), step = (hi - lo) / bins || 1;
  for (const v of vals) out[Math.min(bins - 1, Math.max(0, Math.floor((v - lo) / step)))]++;
  return out.map((c) => (vals.length ? (100 * c) / vals.length : 0));
}

/** Temperatura a lo largo de un segmento (interpolación bilineal), un punto por píxel de longitud. */
export function profile(m: Matrix, a: [number, number], b: [number, number], dx = 0, dy = 0): { d: number; t: number | null }[] {
  const len = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(2, Math.round(len) + 1), out = [];
  for (let k = 0; k < n; k++) {
    const x = a[0] + ((b[0] - a[0]) * k) / (n - 1) + dx, y = a[1] + ((b[1] - a[1]) * k) / (n - 1) + dy;
    const x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0;
    const at = (xx: number, yy: number) => (xx >= 0 && yy >= 0 && xx < m.w && yy < m.h ? m.data[yy * m.w + xx] : NaN);
    const t = at(x0, y0) * (1 - fx) * (1 - fy) + at(Math.min(x0 + 1, m.w - 1), y0) * fx * (1 - fy)
      + at(x0, Math.min(y0 + 1, m.h - 1)) * (1 - fx) * fy + at(Math.min(x0 + 1, m.w - 1), Math.min(y0 + 1, m.h - 1)) * fx * fy;
    out.push({ d: (len * k) / (n - 1), t: Number.isFinite(t) ? t : null });
  }
  return out;
}

/** img − ref con img desplazada (dx, dy) para que coincida con ref; NaN donde no hay solapamiento. */
export function difference(ref: Matrix, img: Matrix, dx: number, dy: number): Matrix {
  const data = new Float32Array(ref.w * ref.h).fill(NaN);
  for (let y = 0; y < ref.h; y++) for (let x = 0; x < ref.w; x++) {
    const xx = x + dx, yy = y + dy;
    if (xx >= 0 && yy >= 0 && xx < img.w && yy < img.h) data[y * ref.w + x] = img.data[yy * img.w + xx] - ref.data[y * ref.w + x];
  }
  return { w: ref.w, h: ref.h, data };
}

// --- Alineación ---------------------------------------------------------------------------------------

/** Magnitud del gradiente (bordes) estandarizada, sobre la imagen reducida por `f` (promedio de bloques).
 *  Los bordes del cuerpo no cambian con el calentamiento de la piel, así que alinean mejor que la
 *  temperatura misma entre capturas antes y después del ejercicio. */
function prep(m: Matrix, f: number): { w: number; h: number; a: Float32Array } {
  const w = Math.floor(m.w / f), h = Math.floor(m.h / f);
  const s = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    let t = 0, n = 0;
    for (let j = 0; j < f; j++) for (let i = 0; i < f; i++) { const v = m.data[(y * f + j) * m.w + x * f + i]; if (Number.isFinite(v)) { t += v; n++; } }
    s[y * w + x] = n ? t / n : 0;
  }
  const a = new Float32Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const gx = (s[y * w + Math.min(w - 1, x + 1)] - s[y * w + Math.max(0, x - 1)]) / 2;
    const gy = (s[Math.min(h - 1, y + 1) * w + x] - s[Math.max(0, y - 1) * w + x]) / 2;
    a[y * w + x] = Math.hypot(gx, gy);
  }
  let mean = 0; for (const v of a) mean += v; mean /= a.length;
  let sd = 0; for (const v of a) sd += (v - mean) ** 2; sd = Math.sqrt(sd / a.length) || 1;
  for (let i = 0; i < a.length; i++) a[i] = (a[i] - mean) / sd;
  return { w, h, a };
}

/** Correlación normalizada en la zona común de las dos imágenes con el corrimiento (dx, dy). */
function ncc(r: { w: number; h: number; a: Float32Array }, g: { a: Float32Array }, dx: number, dy: number): number {
  let n = 0, sx = 0, sy = 0, sxy = 0, sxx = 0, syy = 0;
  const { w, h } = r;
  for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y++) {
    const ro = y * w, go = (y + dy) * w + dx;
    for (let x = Math.max(0, -dx); x < Math.min(w, w - dx); x++) {
      const p = r.a[ro + x], q = g.a[go + x];
      n++; sx += p; sy += q; sxy += p * q; sxx += p * p; syy += q * q;
    }
  }
  const cov = sxy - (sx * sy) / n, vx = sxx - (sx * sx) / n, vy = syy - (sy * sy) / n;
  return cov / (Math.sqrt(vx * vy) || 1);
}

/** Corrimiento (dx, dy) tal que img[y+dy, x+dx] ≈ ref[y, x]. Búsqueda gruesa (÷2) y fina (±2 px)
 *  por correlación normalizada de los bordes; `score` ≈ 1 es coincidencia perfecta, < 0.4 es dudoso
 *  (suele pasar cuando el participante cambió de postura: una traslación no basta y conviene revisar
 *  a mano). No es idéntico a la correlación de fase de align.py. */
export function estimateShift(ref: Matrix, img: Matrix, maxShift = 60): { dx: number; dy: number; score: number } {
  if (ref.w !== img.w || ref.h !== img.h) throw new ThermalFormatError(`tamaños distintos: ${ref.w}×${ref.h} y ${img.w}×${img.h}`);
  const f = 2, rc = prep(ref, f), ic = prep(img, f), M = Math.ceil(maxShift / f);
  let best = { dx: 0, dy: 0, score: -Infinity };
  for (let dy = -M; dy <= M; dy++) for (let dx = -M; dx <= M; dx++) {
    const s = ncc(rc, ic, dx, dy);
    if (s > best.score) best = { dx, dy, score: s };
  }
  const rf = prep(ref, 1), imf = prep(img, 1);
  const cx = best.dx * f, cy = best.dy * f;
  best = { dx: cx, dy: cy, score: -Infinity };
  for (let dy = cy - f; dy <= cy + f; dy++) for (let dx = cx - f; dx <= cx + f; dx++) {
    if (Math.abs(dx) > maxShift || Math.abs(dy) > maxShift) continue;
    const s = ncc(rf, imf, dx, dy);
    if (s > best.score) best = { dx, dy, score: s };
  }
  return best;
}

// --- Color ----------------------------------------------------------------------------------------------

/** Percentiles 1 y 99 de varias matrices: escala de color común para compararlas. */
export function commonRange(ms: Matrix[]): [number, number] {
  const sample: number[] = [];
  for (const m of ms) for (let i = 0; i < m.data.length; i += 7) if (Number.isFinite(m.data[i])) sample.push(m.data[i]);
  sample.sort((a, b) => a - b);
  if (!sample.length) return [20, 35];
  return [sample[Math.floor(sample.length * 0.01)], sample[Math.floor(sample.length * 0.99)]];
}

/** Paleta secuencial de luminosidad creciente (oscuro = frío, claro = caliente), tipo «inferno». */
const STOPS = [[0, 0, 4], [40, 11, 84], [101, 21, 110], [159, 42, 99], [212, 72, 66], [245, 125, 21], [250, 193, 39], [252, 255, 164]];
/** Divergente para diferencias: azul (se enfrió) – gris – rojo (se calentó). */
const DIV = [[27, 100, 190], [132, 185, 243], [236, 236, 236], [244, 160, 120], [200, 50, 40]];
const ramp = (stops: number[][], t: number): [number, number, number] => {
  const u = Math.min(1, Math.max(0, t)) * (stops.length - 1), i = Math.min(stops.length - 2, Math.floor(u)), f = u - i;
  return [0, 1, 2].map((c) => Math.round(stops[i][c] + (stops[i + 1][c] - stops[i][c]) * f)) as [number, number, number];
};
export const colorAt = (t: number) => ramp(STOPS, t);
export const divergingAt = (t: number) => ramp(DIV, t);

// --- Intercambio con config/thermal_rois.json --------------------------------------------------------------

/** Formato de config/thermal_rois.json (vista ANT) para llevar las ROI al pipeline de Python y de vuelta. */
export function toRoisJson(shapes: Shape[], size: { w: number; h: number }, reference: string) {
  const conv = (s: Shape) => (s.type === "rect" ? { name: s.name, type: "rect", x: s.x, y: s.y, w: s.w, h: s.h }
    : { name: s.name, type: "polygon", points: s.points });
  return {
    _comment: "ROI exportadas desde la página EMG-Termo (Analizar › Termografía)", version: "0.1",
    image_size: { width: size.w, height: size.h }, units: "px", delta_reference: reference,
    views: { ANT: { rois: shapes.filter((r) => r.kind === "roi").map(conv) } },
    exclude: { ANT: shapes.filter((r) => r.kind === "exclude").map(conv) },
  };
}

export function fromRoisJson(j: unknown): Shape[] {
  const o = j as { views?: Record<string, { rois?: Record<string, unknown>[] }>; exclude?: Record<string, unknown> };
  const view = o.views?.ANT ? "ANT" : Object.keys(o.views ?? {})[0];
  if (!view) throw new Error("el JSON no tiene «views»");
  const conv = (r: Record<string, unknown>, kind: Kind): Shape | null => {
    if (r.type === "rect" && [r.x, r.y, r.w, r.h].every((v) => typeof v === "number"))
      return { name: String(r.name), kind, type: "rect", x: r.x as number, y: r.y as number, w: r.w as number, h: r.h as number };
    if (r.type === "polygon" && Array.isArray(r.points) && r.points.length >= 3)
      return { name: String(r.name), kind, type: "polygon", points: (r.points as number[][]).map(([x, y]) => [x, y] as [number, number]) };
    return null;
  };
  const ex = o.exclude?.[view];
  return [...(o.views![view].rois ?? []).map((r) => conv(r, "roi")),
    ...((Array.isArray(ex) ? ex : []) as Record<string, unknown>[]).map((r) => conv(r, "exclude"))].filter((s): s is Shape => s !== null);
}
