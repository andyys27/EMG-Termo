/** De dónde sale la matriz de temperaturas:
 *   1. CSV exportado por el software de la cámara (exacto).
 *   2. JPG radiométrico: los JPG de la Fotric TK6/H6 traen, entre la imagen con paleta y la foto visible,
 *      la matriz cruda (uint16 big-endian, ancho×alto) y un bloque con modelo, emisividad, etc. La
 *      conversión cuentas → °C se ajustó contra los CSV de S01 (7 capturas, 773 k píxeles):
 *      error RMS 0.029 °C, igual al redondeo del CSV. Se puede recalibrar subiendo un par CSV+JPG.
 *   3. Imagen con paleta (cualquier cámara, PNG/JPG): se lee el color de cada píxel contra la barra de
 *      colores de la propia imagen y las temperaturas de sus extremos. Aproximado: la resolución es la
 *      de la paleta (~256 colores) y los textos encima de la imagen quedan sin dato. */
import { ThermalFormatError, type Matrix } from "./core";

export type Source = "csv" | "radiometrico" | "color";
export const SOURCE_LABEL: Record<Source, string> = { csv: "CSV", radiometrico: "JPG radiométrico", color: "Imagen por color" };

export interface Calib { a2: number; a1: number; a0: number; rawMin: number; rawMax: number; label: string }
/** Ajuste sobre S01 (Fotric TK6, ε 0.98, T reflejada 23 °C). Válido en 5117–6260 cuentas (≈ 19–33 °C). */
export const FOTRIC_DEFAULT: Calib = { a2: -1.3127289055184874e-6, a1: 0.029958875728302713, a0: -98.26864109849853, rawMin: 5117, rawMax: 6260, label: "Fotric TK6 · ajuste S01 (ε 0.98)" };
const CAL_KEY = "termo_calib";
export const loadCalib = (): Calib => { try { return { ...FOTRIC_DEFAULT, ...JSON.parse(localStorage.getItem(CAL_KEY) || "{}") }; } catch { return FOTRIC_DEFAULT; } };
export const saveCalib = (c: Calib | null) => (c ? localStorage.setItem(CAL_KEY, JSON.stringify(c)) : localStorage.removeItem(CAL_KEY));

const SIZES: [number, number][] = [[384, 288], [640, 480], [320, 240], [160, 120], [256, 192], [480, 360], [1024, 768], [80, 60]];

/** Los JPG de la cámara traen JPEG concatenados (térmica con paleta y foto visible). */
export function splitJpg(buf: ArrayBuffer): Blob[] {
  const b = new Uint8Array(buf);
  const starts: number[] = [];
  for (let i = 0; i < b.length - 3; i++) {
    if (b[i] === 0xff && b[i + 1] === 0xd8 && b[i + 2] === 0xff && (b[i + 3] === 0xdb || (b[i + 3] >= 0xe0 && b[i + 3] <= 0xef))) starts.push(i);
  }
  return starts.map((a, k) => new Blob([b.slice(a, starts[k + 1] ?? b.length)], { type: "image/jpeg" }));
}

export interface RawImage { raw: Uint16Array; w: number; h: number; meta: Record<string, string | number> }

/** Busca la matriz cruda entre el fin del primer JPEG y el inicio del segundo. null si no hay. */
export function findRadiometric(buf: ArrayBuffer): RawImage | null {
  const b = new Uint8Array(buf);
  let eoi = -1;
  for (let i = 2; i < b.length - 1; i++) if (b[i] === 0xff && b[i + 1] === 0xd9) { eoi = i + 2; break; }
  if (eoi < 0) return null;
  let soi = -1;
  for (let i = eoi; i < b.length - 2; i++) if (b[i] === 0xff && b[i + 1] === 0xd8 && b[i + 2] === 0xff) { soi = i; break; }
  const end = soi < 0 ? b.length : soi, gap = end - eoi;
  const size = SIZES.find(([w, h]) => gap >= w * h * 2 && gap - w * h * 2 < 65536);
  if (!size) return null;
  const [w, h] = size, dv = new DataView(buf, eoi, gap);
  const raw = new Uint16Array(w * h);
  let lo = 65535, hi = 0;
  for (let i = 0; i < w * h; i++) { raw[i] = dv.getUint16(i * 2, false); lo = Math.min(lo, raw[i]); hi = Math.max(hi, raw[i]); }
  if (hi - lo < 10 || hi === 65535) return null; // No parece una imagen
  const meta: Record<string, string | number> = {};
  const tStart = w * h * 2, tLen = gap - tStart;
  try {
    const n = dv.getUint32(tStart + 22, false);
    if (n > 0 && n < 64) meta.modelo = new TextDecoder().decode(new Uint8Array(buf, eoi + tStart + 26, n)).split(",")[0];
    if (tLen === 10177) { // Distribución observada en la Fotric TK6
      const f = (o: number) => dv.getFloat32(tStart + o, false);
      if (f(9987) > 0.1 && f(9987) <= 1) meta.emisividad = Math.round(f(9987) * 1000) / 1000;
      if (f(9971) > 200 && f(9971) < 400) meta.t_reflejada_c = Math.round((f(9971) - 273.15) * 100) / 100;
      if (f(9979) > 0 && f(9979) < 100) meta.distancia_m = Math.round(f(9979) * 100) / 100;
    }
  } catch { /* Metadatos opcionales */ }
  return { raw, w, h, meta };
}

export function rawToMatrix(r: RawImage, c: Calib): { m: Matrix; outOfRange: number } {
  const data = new Float32Array(r.w * r.h);
  let out = 0;
  for (let i = 0; i < data.length; i++) {
    const x = r.raw[i];
    data[i] = c.a2 * x * x + c.a1 * x + c.a0;
    if (x < c.rawMin - 50 || x > c.rawMax + 50) out++;
  }
  return { m: { w: r.w, h: r.h, data }, outOfRange: out / data.length };
}

/** Recalibra con un par (JPG radiométrico + su CSV): mínimos cuadrados de °C = a2·x² + a1·x + a0. */
export function fitCalib(r: RawImage, m: Matrix, label: string): Calib & { rms: number } {
  if (r.w !== m.w || r.h !== m.h) throw new ThermalFormatError("el CSV y el JPG no tienen el mismo tamaño");
  const mx = r.raw.reduce((s, v) => s + v, 0) / r.raw.length;
  // Centrar x mejora el condicionamiento de las ecuaciones normales
  let S = [0, 0, 0, 0, 0], T = [0, 0, 0];
  for (let i = 0; i < r.raw.length; i++) {
    const x = r.raw[i] - mx, y = m.data[i];
    S = [S[0] + 1, S[1] + x, S[2] + x * x, S[3] + x ** 3, S[4] + x ** 4];
    T = [T[0] + y, T[1] + x * y, T[2] + x * x * y];
  }
  const A = [[S[0], S[1], S[2]], [S[1], S[2], S[3]], [S[2], S[3], S[4]]];
  const det = (M: number[][]) => M[0][0] * (M[1][1] * M[2][2] - M[1][2] * M[2][1]) - M[0][1] * (M[1][0] * M[2][2] - M[1][2] * M[2][0]) + M[0][2] * (M[1][0] * M[2][1] - M[1][1] * M[2][0]);
  const D = det(A);
  const col = (k: number) => A.map((row, i) => row.map((v, j) => (j === k ? T[i] : v)));
  const [c0, c1, c2] = [0, 1, 2].map((k) => det(col(k)) / D);
  // Volver a x sin centrar: c2(x−m)² + c1(x−m) + c0
  const a2 = c2, a1 = c1 - 2 * c2 * mx, a0 = c2 * mx * mx - c1 * mx + c0;
  let se = 0, lo = 65535, hi = 0;
  for (let i = 0; i < r.raw.length; i++) { const x = r.raw[i]; se += (a2 * x * x + a1 * x + a0 - m.data[i]) ** 2; lo = Math.min(lo, x); hi = Math.max(hi, x); }
  return { a2, a1, a0, rawMin: lo, rawMax: hi, label, rms: Math.sqrt(se / r.raw.length) };
}

// --- Imagen por color ------------------------------------------------------------------------------------

export async function decodeImage(blob: Blob): Promise<ImageData> {
  const bmp = await createImageBitmap(blob);
  const c = document.createElement("canvas");
  c.width = bmp.width; c.height = bmp.height;
  const ctx = c.getContext("2d", { willReadFrequently: true })!;
  ctx.drawImage(bmp, 0, 0);
  return ctx.getImageData(0, 0, bmp.width, bmp.height);
}

/** Barra de colores: rectángulo sobre la imagen y la temperatura de cada extremo. El extremo «inicio»
 *  es arriba (barra vertical) o izquierda (horizontal). */
export interface ColorCalib { x: number; y: number; w: number; h: number; tStart: number | null; tEnd: number | null }

/** Tabla de colores de la barra: un color por posición a lo largo de su eje largo (mediana del ancho). */
function barLut(img: ImageData, c: ColorCalib): [number, number, number][] {
  const vertical = c.h >= c.w, n = vertical ? c.h : c.w, across = vertical ? c.w : c.h, lut: [number, number, number][] = [];
  for (let k = 0; k < n; k++) {
    const ch: number[][] = [[], [], []];
    for (let j = Math.floor(across * 0.25); j < Math.ceil(across * 0.75); j++) {
      const x = vertical ? c.x + j : c.x + k, y = vertical ? c.y + k : c.y + j;
      if (x < 0 || y < 0 || x >= img.width || y >= img.height) continue;
      const o = (y * img.width + x) * 4;
      for (let q = 0; q < 3; q++) ch[q].push(img.data[o + q]);
    }
    if (ch[0].length) lut.push(ch.map((v) => v.sort((a, b) => a - b)[v.length >> 1]) as [number, number, number]);
  }
  return lut;
}

/** Temperatura por píxel buscando el color más parecido de la barra; sin dato si ninguno se parece
 *  (textos, cursores, la propia barra). `maxDist`: distancia RGB máxima aceptada. */
export function colorToMatrix(img: ImageData, c: ColorCalib, maxDist = 40): { m: Matrix; unmatched: number } {
  if (c.tStart === null || c.tEnd === null) throw new ThermalFormatError("faltan las temperaturas de la barra");
  const lut = barLut(img, c);
  if (lut.length < 8) throw new ThermalFormatError("la barra de colores es demasiado corta");
  const cache = new Map<number, number>();
  const data = new Float32Array(img.width * img.height);
  let miss = 0;
  for (let i = 0; i < data.length; i++) {
    const x = i % img.width, y = Math.floor(i / img.width);
    if (x >= c.x && x < c.x + c.w && y >= c.y && y < c.y + c.h) { data[i] = NaN; continue; }
    const r = img.data[i * 4], g = img.data[i * 4 + 1], b = img.data[i * 4 + 2], key = (r << 16) | (g << 8) | b;
    let t = cache.get(key);
    if (t === undefined) {
      let best = Infinity, bi = 0;
      for (let k = 0; k < lut.length; k++) {
        const d = (lut[k][0] - r) ** 2 + (lut[k][1] - g) ** 2 + (lut[k][2] - b) ** 2;
        if (d < best) { best = d; bi = k; }
      }
      t = Math.sqrt(best) > maxDist ? NaN : c.tStart + ((c.tEnd - c.tStart) * bi) / (lut.length - 1);
      cache.set(key, t);
    }
    if (Number.isNaN(t)) miss++;
    data[i] = t;
  }
  return { m: { w: img.width, h: img.height, data }, unmatched: miss / data.length };
}

/** Busca la barra de colores: una franja de color uniforme a lo ancho (cada renglón es de un solo
 *  color) y que cambia de color a lo largo de un tramo largo. Revisa columnas (barra vertical) cerca de
 *  los bordes. Solo es una sugerencia; el usuario la ajusta arrastrando. */
export function guessBar(img: ImageData): ColorCalib {
  const { width: W, height: H, data } = img;
  const px = (x: number, y: number) => { const o = (y * W + x) * 4; return [data[o], data[o + 1], data[o + 2]]; };
  const dist = (a: number[], b: number[]) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
  // Renglón y de la columna x es «de barra» si los vecinos ±2 px a los lados tienen el mismo color
  const uniform = (x: number, y: number) => x >= 2 && x < W - 2 && dist(px(x, y), px(x - 2, y)) < 24 && dist(px(x, y), px(x + 2, y)) < 24;
  let best = { score: 0, x: W - 20, y0: Math.floor(H * 0.15), y1: Math.floor(H * 0.85) };
  // Sin candidato se propone una franja cerca del borde derecho
  const xs = [...Array.from({ length: Math.floor(W * 0.2) }, (_, k) => W - 3 - k), ...Array.from({ length: Math.floor(W * 0.2) }, (_, k) => 2 + k)];
  for (const x of xs) {
    let start = -1;
    const close = (end: number) => { // Evalúa el tramo [start, end)
      const run = end - start;
      if (start < 0 || run < H * 0.25) return;
      // Una barra recorre toda la paleta: su color se aleja mucho del primero y cambia de forma
      // sostenida (recorrido de color muestreado cada 3 renglones, ignorando el ruido < 10)
      const first = px(x, start);
      let span = 0, path = 0;
      for (let y = start; y < end; y += 3) {
        span = Math.max(span, dist(first, px(x, y)));
        if (y + 3 < end) { const d = dist(px(x, y), px(x, y + 3)); if (d > 10) path += d; }
      }
      if (span <= 250 || path <= best.score) return;
      // Estrecha (≤ 8 % del ancho) y distinta de lo que tiene a los lados en la mayoría del tramo
      const mid = (start + end) >> 1;
      let a = x, b = x;
      while (a > 0 && x - a < W && dist(px(a - 1, mid), px(x, mid)) < 24) a--;
      while (b < W - 1 && dist(px(b + 1, mid), px(x, mid)) < 24) b++;
      if (b - a + 1 > W * 0.08) return;
      let edge = 0, n = 0;
      for (let y = start; y < end; y += 4) {
        n++;
        const c = px(x, y), l = a >= 3 ? px(a - 3, y) : null, r = b + 3 < W ? px(b + 3, y) : null;
        if ((!l || dist(c, l) > 40) && (!r || dist(c, r) > 40)) edge++;
      }
      if (edge / n < 0.6) return;
      best = { score: path, x, y0: start, y1: end - 1 };
    };
    let miss = 0, last = -1; // Tolera hasta 2 renglones sueltos (cambios bruscos de la paleta)
    for (let y = 1; y < H; y++) {
      const jump = dist(px(x, y), px(x, y - 1));
      if (jump > 150 && start >= 0) { close(last + 1); start = -1; miss = 0; } // Borde de la barra: corte sin tolerancia
      if (uniform(x, y) && jump < 60) { if (start < 0) start = y; miss = 0; last = y; }
      else if (jump > 150 && uniform(x, y)) { start = y; miss = 0; last = y; }
      else if (start >= 0 && ++miss > 2) { close(last + 1); start = -1; miss = 0; }
    }
    if (start >= 0) close(last + 1);
  }
  let x0 = best.x, x1 = best.x;
  const mid = Math.floor((best.y0 + best.y1) / 2);
  while (x0 > 0 && dist(px(x0 - 1, mid), px(best.x, mid)) < 24) x0--;
  while (x1 < W - 1 && dist(px(x1 + 1, mid), px(best.x, mid)) < 24) x1++;
  // Recorta los extremos mientras el centro de la barra tenga el color de lo que hay a sus lados (fondo)
  const cx = (x0 + x1) >> 1;
  const likeSide = (y: number) => [x0 - 3, x1 + 3].some((sx) => sx >= 0 && sx < W && dist(px(cx, y), px(sx, y)) < 30);
  while (best.y1 - best.y0 > 8 && likeSide(best.y1)) best.y1--;
  while (best.y1 - best.y0 > 8 && likeSide(best.y0)) best.y0++;
  return { x: x0, y: best.y0, w: x1 - x0 + 1, h: best.y1 - best.y0 + 1, tStart: null, tEnd: null };
}
