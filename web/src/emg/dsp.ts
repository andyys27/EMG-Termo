/** Procesamiento de EMG en el navegador. Reproduce host/emgthermo/processing/emg/ (scipy):
 *  butter(..., output="sos") + sosfiltfilt, iirnotch, RMS por ventanas, envolvente, Welch y find_peaks.
 *  Verificado contra scipy en dsp.check (diferencias del orden de 1e-9). */

type C = [number, number];
const cadd = (a: C, b: C): C => [a[0] + b[0], a[1] + b[1]];
const csub = (a: C, b: C): C => [a[0] - b[0], a[1] - b[1]];
const cmul = (a: C, b: C): C => [a[0] * b[0] - a[1] * b[1], a[0] * b[1] + a[1] * b[0]];
const cdiv = (a: C, b: C): C => { const d = b[0] * b[0] + b[1] * b[1]; return [(a[0] * b[0] + a[1] * b[1]) / d, (a[1] * b[0] - a[0] * b[1]) / d]; };
const csqrt = (a: C): C => { const r = Math.hypot(a[0], a[1]); const re = Math.sqrt((r + a[0]) / 2), im = Math.sign(a[1] || 1) * Math.sqrt((r - a[0]) / 2); return [re, im]; };
const cs = (x: number): C => [x, 0];

/** Secciones de segundo orden: [b0, b1, b2, a0(=1), a1, a2]. */
export type Sos = number[][];

/** Butterworth digital como scipy.signal.butter(order, Wn, btype, fs=fs, output="sos"). */
export function butter(order: number, cutoff: number | [number, number], btype: "lowpass" | "highpass" | "bandpass", fs: number): Sos {
  // Prototipo analógico: polos en el semicírculo izquierdo, sin ceros, ganancia 1
  let p: C[] = Array.from({ length: order }, (_, k) => {
    const m = -order + 1 + 2 * k, th = (Math.PI * m) / (2 * order);
    return [-Math.cos(th), -Math.sin(th)] as C; // -exp(i·π·m/(2N))
  });
  let z: C[] = [], k = 1;
  const warp = (f: number) => 2 * fs * Math.tan((Math.PI * f) / fs); // pre-distorsión (fs2 = 2·fs)
  if (btype === "lowpass") {
    const wo = warp(cutoff as number);
    p = p.map((x) => cmul(x, cs(wo))); k = wo ** order;
  } else if (btype === "highpass") {
    const wo = warp(cutoff as number);
    let prod: C = [1, 0];
    for (const x of p) prod = cmul(prod, cmul(cs(-1), x));
    k = 1 / prod[0];
    p = p.map((x) => cdiv(cs(wo), x)); z = Array.from({ length: order }, () => cs(0));
  } else {
    const [lo, hi] = cutoff as [number, number];
    const wl = warp(lo), wh = warp(hi), bw = wh - wl, wo = Math.sqrt(wl * wh);
    const lp = p.map((x) => cmul(x, cs(bw / 2)));
    p = lp.flatMap((x) => { const r = csqrt(csub(cmul(x, x), cs(wo * wo))); return [cadd(x, r), csub(x, r)]; });
    z = Array.from({ length: order }, () => cs(0)); k = bw ** order;
  }
  // Transformación bilineal
  const f2 = cs(2 * fs);
  let num: C = [1, 0], den: C = [1, 0];
  for (const x of z) num = cmul(num, csub(f2, x));
  for (const x of p) den = cmul(den, csub(f2, x));
  k *= cdiv(num, den)[0];
  const zd = [...z.map((x) => cdiv(cadd(f2, x), csub(f2, x))), ...Array.from({ length: p.length - z.length }, () => cs(-1))];
  const pd = p.map((x) => cdiv(cadd(f2, x), csub(f2, x)));
  return zpk2sos(zd, pd, k);
}

/** Agrupa polos conjugados en secciones; a cada sección le tocan dos ceros (reales en ±1). */
function zpk2sos(z: C[], p: C[], k: number): Sos {
  const eps = 1e-10;
  const cplx = p.filter((x) => x[1] > eps).sort((a, b) => Math.hypot(...a) - Math.hypot(...b));
  const real = p.filter((x) => Math.abs(x[1]) <= eps).map((x) => x[0]).sort((a, b) => Math.abs(a) - Math.abs(b));
  const zr = z.map((x) => x[0]).sort((a, b) => a - b);
  const sections: { p: number[]; z: number[] }[] = [];
  for (const x of cplx) sections.push({ p: [-2 * x[0], x[0] ** 2 + x[1] ** 2], z: [] });
  for (let i = 0; i < real.length; i += 2) {
    const a = real[i], b = real[i + 1];
    sections.push({ p: b === undefined ? [-a, 0] : [-(a + b), a * b], z: [] });
  }
  // Repartir ceros de dos en dos (uno de −1 y uno de +1 en pasa-banda)
  const zeros = [...zr];
  const neg = zeros.filter((x) => x < 0), pos = zeros.filter((x) => x >= 0);
  const sos: Sos = sections.map((s) => {
    const zz: number[] = [];
    if (neg.length && pos.length) zz.push(neg.shift()!, pos.shift()!);
    else while (zz.length < 2 && (neg.length || pos.length)) zz.push((neg.length ? neg : pos).shift()!);
    const b = zz.length === 2 ? [1, -(zz[0] + zz[1]), zz[0] * zz[1]] : zz.length === 1 ? [1, -zz[0], 0] : [1, 0, 0];
    return [...b, 1, ...s.p];
  });
  sos[0] = [sos[0][0] * k, sos[0][1] * k, sos[0][2] * k, ...sos[0].slice(3)];
  return sos;
}

/** scipy.signal.iirnotch(f0, Q, fs) como una sección. */
export function iirnotch(f0: number, Q: number, fs: number): Sos {
  const w0 = (2 * f0) / fs, bw = (w0 / Q) * Math.PI, w = w0 * Math.PI;
  const beta = Math.tan(bw / 2), g = 1 / (1 + beta);
  return [[g, -2 * g * Math.cos(w), g, 1, -2 * g * Math.cos(w), 2 * g - 1]];
}

/** Condiciones iniciales de estado estacionario (scipy.signal.sosfilt_zi). */
function sosZi(sos: Sos): number[][] {
  let scale = 1;
  return sos.map(([b0, b1, b2, , a1, a2]) => {
    // lfilter_zi para orden 2: (I − Aᵀ)·zi = b[1:] − a[1:]·b0
    const B1 = b1 - a1 * b0, B2 = b2 - a2 * b0;
    const m00 = 1 + a1, m01 = -1, m10 = a2, m11 = 1, det = m00 * m11 - m01 * m10;
    const zi = [(B1 * m11 - m01 * B2) / det, (m00 * B2 - m10 * B1) / det].map((v) => v * scale);
    scale *= (b0 + b1 + b2) / (1 + a1 + a2);
    return zi;
  });
}

function sosfilt(sos: Sos, x: Float64Array, zi?: number[][]): Float64Array {
  const y = Float64Array.from(x);
  sos.forEach(([b0, b1, b2, , a1, a2], s) => {
    let z1 = zi ? zi[s][0] : 0, z2 = zi ? zi[s][1] : 0;
    for (let n = 0; n < y.length; n++) {
      const xn = y[n], yn = b0 * xn + z1;
      z1 = b1 * xn - a1 * yn + z2; z2 = b2 * xn - a2 * yn; y[n] = yn;
    }
  });
  return y;
}

/** Filtrado de fase cero como scipy.signal.sosfiltfilt (extensión impar, padlen por defecto). */
export function filtfilt(sos: Sos, x: ArrayLike<number>): Float64Array {
  const n = x.length, ntaps = 2 * sos.length + 1;
  let pad = 3 * (ntaps - Math.min(sos.filter((s) => s[2] === 0).length, sos.filter((s) => s[5] === 0).length));
  pad = Math.min(pad, n - 1);
  const ext = new Float64Array(n + 2 * pad);
  for (let i = 0; i < pad; i++) ext[i] = 2 * x[0] - x[pad - i];
  for (let i = 0; i < n; i++) ext[pad + i] = x[i];
  for (let i = 0; i < pad; i++) ext[pad + n + i] = 2 * x[n - 1] - x[n - 2 - i];
  const zi = sosZi(sos);
  let y = sosfilt(sos, ext, zi.map((z) => z.map((v) => v * ext[0])));
  y.reverse();
  y = sosfilt(sos, y, zi.map((z) => z.map((v) => v * y[0])));
  y.reverse();
  return y.slice(pad, pad + n);
}

export interface FilterCfg { low: number | null; high: number; notch: number | null; order: number }

/** Como filters.bandpass de Python: resta la media, pasa-banda (o pasa-bajas) y notch opcional. */
export function bandpass(x: ArrayLike<number>, fs: number, c: FilterCfg): Float64Array {
  const hi = Math.min(c.high, 0.45 * fs);
  let mean = 0; for (let i = 0; i < x.length; i++) mean += x[i]; mean /= x.length;
  const xc = new Float64Array(x.length); for (let i = 0; i < x.length; i++) xc[i] = x[i] - mean;
  let y = filtfilt(c.low ? butter(c.order, [c.low, hi], "bandpass", fs) : butter(c.order, hi, "lowpass", fs), xc);
  if (c.notch && c.notch < fs / 2) y = filtfilt(iirnotch(c.notch, 30, fs), y);
  return y;
}

/** Envolvente lineal: rectificación de onda completa + pasa-bajas de fase cero. */
export function envelope(x: ArrayLike<number>, fs: number, lowpass: number, order = 4): Float64Array {
  const r = new Float64Array(x.length); for (let i = 0; i < x.length; i++) r[i] = Math.abs(x[i]);
  return filtfilt(butter(order, lowpass, "lowpass", fs), r).map((v) => Math.max(0, v));
}

/** RMS en ventanas: (t_centro, rms), igual que moving_rms. */
export function movingRms(x: ArrayLike<number>, fs: number, windowMs: number, overlap: number, t0 = 0): { t: Float64Array; v: Float64Array } {
  const n = Math.round(windowMs * 1e-3 * fs), hop = Math.max(1, Math.round(n * (1 - overlap)));
  if (x.length < n) return { t: new Float64Array(), v: new Float64Array() };
  const c = new Float64Array(x.length + 1);
  for (let i = 0; i < x.length; i++) c[i + 1] = c[i] + x[i] * x[i];
  const m = Math.floor((x.length - n) / hop) + 1, t = new Float64Array(m), v = new Float64Array(m);
  for (let k = 0; k < m; k++) { const s = k * hop; v[k] = Math.sqrt((c[s + n] - c[s]) / n); t[k] = t0 + (s + n / 2) / fs; }
  return { t, v };
}

// --- Espectro ------------------------------------------------------------------------------------------

function fftMag2(re: Float64Array): Float64Array {
  // FFT radix-2 (n potencia de 2) y |X|² de la mitad positiva
  const n = re.length, im = new Float64Array(n), r = Float64Array.from(re);
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) { [r[i], r[j]] = [r[j], r[i]]; }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len, wr = Math.cos(ang), wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1, ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ar = r[i + k], ai = im[i + k], br = r[i + k + len / 2] * cr - im[i + k + len / 2] * ci, bi = r[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        r[i + k] = ar + br; im[i + k] = ai + bi; r[i + k + len / 2] = ar - br; im[i + k + len / 2] = ai - bi;
        const t = cr * wr - ci * wi; ci = cr * wi + ci * wr; cr = t;
      }
    }
  }
  const out = new Float64Array(n / 2 + 1);
  for (let k = 0; k <= n / 2; k++) out[k] = r[k] * r[k] + im[k] * im[k];
  return out;
}

function dftMag2(x: Float64Array): Float64Array {
  const n = x.length, out = new Float64Array(Math.floor(n / 2) + 1);
  for (let k = 0; k < out.length; k++) {
    let re = 0, im = 0;
    for (let j = 0; j < n; j++) { const a = (-2 * Math.PI * k * j) / n; re += x[j] * Math.cos(a); im += x[j] * Math.sin(a); }
    out[k] = re * re + im * im;
  }
  return out;
}

/** Welch (Hann, 50 % de traslape, sin tendencia constante, densidad unilateral), como scipy.signal.welch. */
export function welch(x: ArrayLike<number>, fs: number, nperseg = 512): { f: Float64Array; p: Float64Array } {
  const n = Math.min(nperseg, x.length), step = n - Math.floor(n / 2);
  const w = Float64Array.from({ length: n }, (_, i) => 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n)); // Hann periódica
  const wss = w.reduce((s, v) => s + v * v, 0);
  const pow2 = (n & (n - 1)) === 0;
  const nb = Math.floor(n / 2) + 1, acc = new Float64Array(nb);
  let segs = 0;
  for (let s = 0; s + n <= x.length; s += step) {
    let mean = 0; for (let i = 0; i < n; i++) mean += x[s + i]; mean /= n;
    const seg = new Float64Array(n); for (let i = 0; i < n; i++) seg[i] = (x[s + i] - mean) * w[i];
    const m = pow2 ? fftMag2(seg) : dftMag2(seg);
    for (let k = 0; k < nb; k++) acc[k] += m[k];
    segs++;
  }
  const p = acc.map((v, k) => (v / Math.max(1, segs) / (fs * wss)) * (k === 0 || (n % 2 === 0 && k === nb - 1) ? 1 : 2));
  return { f: Float64Array.from({ length: nb }, (_, k) => (k * fs) / n), p };
}

/** Frecuencia mediana y media (Hz) del espectro de Welch dentro de `band`, como median_frequency. */
export function spectralFreqs(x: ArrayLike<number>, fs: number, band: [number, number]): { mdf: number; mnf: number } {
  if (x.length < 64) return { mdf: NaN, mnf: NaN };
  const { f, p } = welch(x, fs, Math.min(x.length, 512));
  const idx = [...f.keys()].filter((i) => f[i] >= band[0] && f[i] <= band[1]);
  const tot = idx.reduce((s, i) => s + p[i], 0);
  if (!idx.length || tot <= 0) return { mdf: NaN, mnf: NaN };
  let c = 0, mdf = NaN;
  for (const i of idx) { c += p[i]; if (c >= tot / 2) { mdf = f[i]; break; } }
  return { mdf, mnf: idx.reduce((s, i) => s + f[i] * p[i], 0) / tot };
}

/** Picos como scipy.signal.find_peaks(x, height=h, distance=d): máximos locales (mesetas al centro),
 *  altura mínima y separación mínima priorizando los más altos. */
export function findPeaks(x: ArrayLike<number>, height: number, distance: number): number[] {
  const cand: number[] = [];
  for (let i = 1; i < x.length - 1; i++) {
    if (x[i] > x[i - 1]) {
      let j = i;
      while (j + 1 < x.length && x[j + 1] === x[i]) j++;
      if (j + 1 < x.length && x[j + 1] < x[i]) { cand.push((i + j) >> 1); i = j; }
    }
  }
  const hi = cand.filter((i) => x[i] >= height);
  if (distance <= 1) return hi;
  const keep = new Set(hi);
  for (const i of [...hi].sort((a, b) => x[b] - x[a])) {
    if (!keep.has(i)) continue;
    for (const j of hi) if (j !== i && keep.has(j) && Math.abs(j - i) < distance) keep.delete(j);
  }
  return hi.filter((i) => keep.has(i));
}

export const percentile = (v: ArrayLike<number>, q: number) => {
  const s = Float64Array.from(v).sort(), p = (q / 100) * (s.length - 1), k = Math.floor(p);
  return s.length ? s[k] + (s[Math.min(k + 1, s.length - 1)] - s[k]) * (p - k) : NaN;
};
