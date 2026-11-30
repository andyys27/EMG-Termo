/** Análisis de EMG independiente del protocolo: el usuario define (o importa) etapas con un rol y el
 *  resto se calcula igual que pipeline.py, sin depender de nombres como SERIE_k o MVC. */
import { bandpass, butter, envelope, filtfilt, findPeaks, movingRms, percentile, spectralFreqs, type FilterCfg } from "./dsp";

export type Role = "rest" | "mvc" | "task" | "pause" | "recovery" | "other";
export const ROLE_LABEL: Record<Role, string> = {
  rest: "Reposo (línea base)", mvc: "CVM (normalización)", task: "Tarea (repeticiones)", pause: "Descanso", recovery: "Recuperación", other: "Otra",
};
export interface Segment { label: string; role: Role; a: number; b: number }
export interface Channel { name: string; raw: Float64Array } // mV, ya con la escala aplicada
export interface Signal { fs: number; t0: number; channels: Channel[] }

export type NormMethod = "mvc" | "max_rms" | "mean_peaks";
export const NORM_LABEL: Record<NormMethod, string> = { mvc: "% de la CVM", max_rms: "% del RMS máximo", mean_peaks: "% del pico medio de las repeticiones" };

export interface Settings {
  filter: FilterCfg; rmsMs: number; rmsOverlap: number; envHz: number;
  repMinS: number; repRelHeight: number; refChannel: number; norm: NormMethod;
  onsetK: number; onsetMinMs: number; phases: boolean; mvcEdgeS: number;
  maxReps: number | null; // Máximo de repeticiones por etapa (se quedan las más altas)
  crosstalk: { src: number; dst: number } | null; // Resta la fuga de un canal en otro (ADC multiplexado)
}
export const DEFAULTS: Settings = {
  filter: { low: 20, high: 300, notch: null, order: 4 }, rmsMs: 500, rmsOverlap: 0.5, envHz: 3,
  repMinS: 1.2, repRelHeight: 0.3, refChannel: 0, norm: "mvc", onsetK: 3, onsetMinMs: 25, phases: true, mvcEdgeS: 1, maxReps: null, crosstalk: null,
};

/** Fuga entre canales, como correct_crosstalk (modo adaptive) de pipeline.py: dst ← dst − k(t)·src,
 *  con k por mínimos cuadrados en ventanas de 0.5 s (banda 10–450 Hz), limitado a [0, 0.5] e
 *  interpolado. Devuelve la señal corregida y la k mediana. */
export function correctCrosstalk(src: Float64Array, dst: Float64Array, fs: number, windowS = 0.5, kMax = 0.5): { y: Float64Array; kMedian: number; removedPct: number } {
  const sos = butter(4, [10, Math.min(450, 0.45 * fs)], "bandpass", fs);
  const demean = (v: Float64Array) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return v.map((x) => x - m); };
  const x = filtfilt(sos, demean(src)), yb = filtfilt(sos, demean(dst));
  const n = Math.round(fs * windowS), m = Math.floor(x.length / n), kw: number[] = [];
  for (let w = 0; w < m; w++) {
    let xy = 0, xx = 0;
    for (let i = w * n; i < (w + 1) * n; i++) { xy += x[i] * yb[i]; xx += x[i] * x[i]; }
    kw.push(Math.min(kMax, Math.max(0, xy / Math.max(xx, 1e-12))));
  }
  const y = Float64Array.from(dst), c = (w: number) => (w + 0.5) * n;
  let vb = 0, va = 0;
  for (let i = 0; i < x.length; i++) {
    const p = i / n - 0.5, w = Math.max(0, Math.min(m - 1, Math.floor(p))), w2 = Math.min(m - 1, w + 1);
    const k = i <= c(0) ? kw[0] : i >= c(m - 1) ? kw[m - 1] : kw[w] + ((kw[w2] - kw[w]) * (i - c(w))) / (c(w2) - c(w) || 1);
    y[i] = dst[i] - k * x[i];
    vb += yb[i] ** 2; va += (yb[i] - k * x[i]) ** 2;
  }
  return { y, kMedian: percentile(kw, 50), removedPct: 100 * (1 - va / vb) };
}

export interface Processed { name: string; y: Float64Array; env: Float64Array; envOnset: Float64Array; rms: { t: Float64Array; v: Float64Array } }
export interface Rep { seg: number; segLabel: string; k: number; a: number; b: number; peak: number }
export interface RepRow {
  rep: Rep; ch: string; rmsMean: number; rmsMax: number; pct: number; mdf: number; mnf: number; iemg: number; envPeak: number;
  onset: number | null; onsetStatus: string;
}
export interface SegRow { seg: Segment; ch: string; rmsMean: number; rmsMax: number; mdf: number; mnf: number; iemg: number; pct: number }
export interface PhaseRow { ch: string; phase: string; mean: number; sd: number; n: number }
export interface Result {
  proc: Processed[]; reps: Rep[]; repRows: RepRow[]; segRows: SegRow[]; refs: Record<string, { method: NormMethod; value: number; note?: string }>;
  phases: PhaseRow[]; cci: { rep: Rep; value: number }[]; warnings: string[];
}

const idx = (sig: Signal, t: number) => Math.max(0, Math.min(sig.channels[0].raw.length, Math.round((t - sig.t0) * sig.fs)));
const slice = (x: Float64Array, sig: Signal, a: number, b: number) => x.subarray(idx(sig, a), idx(sig, b));
function rmsStats(r: { t: Float64Array; v: Float64Array }, a: number, b: number) {
  let s = 0, n = 0, mx = NaN;
  for (let i = 0; i < r.t.length; i++) if (r.t[i] >= a && r.t[i] < b) { s += r.v[i]; n++; mx = Number.isNaN(mx) ? r.v[i] : Math.max(mx, r.v[i]); }
  return { mean: n ? s / n : NaN, max: mx, n };
}
const iemg = (y: Float64Array, fs: number) => { let s = 0; for (const v of y) s += Math.abs(v); return s / fs; }; // mV·s

export function process(sig: Signal, s: Settings): Processed[] {
  const raws = sig.channels.map((c) => c.raw);
  const xt = s.crosstalk;
  if (xt && raws[xt.src] && raws[xt.dst] && xt.src !== xt.dst) raws[xt.dst] = correctCrosstalk(raws[xt.src], raws[xt.dst], sig.fs).y;
  return sig.channels.map((c, ci) => {
    const y = bandpass(raws[ci], sig.fs, s.filter);
    return { name: c.name, y, env: envelope(y, sig.fs, s.envHz), envOnset: envelope(y, sig.fs, 10), rms: movingRms(y, sig.fs, s.rmsMs, s.rmsOverlap, sig.t0) };
  });
}

/** Repeticiones: picos de la envolvente del canal de referencia dentro de cada etapa de tarea
 *  (o de toda la grabación si no hay). Límites a medio camino entre picos, como reps_from_emg. */
export function detectReps(sig: Signal, proc: Processed[], segs: Segment[], s: Settings): Rep[] {
  const env = proc[s.refChannel]?.env ?? proc[0].env;
  const tasks = segs.map((g, i) => ({ g, i })).filter(({ g }) => g.role === "task");
  const T1 = sig.t0 + sig.channels[0].raw.length / sig.fs;
  const wins = tasks.length ? tasks : [{ g: { label: "Grabación", role: "task" as Role, a: sig.t0, b: T1 }, i: -1 }];
  const reps: Rep[] = [];
  for (const { g, i } of wins) {
    const ia = idx(sig, g.a), ib = idx(sig, g.b), e = env.subarray(ia, ib);
    if (e.length < 3) continue;
    let mx = -Infinity; for (const v of e) mx = Math.max(mx, v);
    const base = percentile(e, 10);
    let pk = findPeaks(e, base + s.repRelHeight * (mx - base), Math.max(1, Math.round(0.6 * s.repMinS * sig.fs)));
    if (s.maxReps && pk.length > s.maxReps) pk = [...pk].sort((p, q) => e[q] - e[p]).slice(0, s.maxReps).sort((p, q) => p - q);
    if (!pk.length) continue;
    const tp = pk.map((p) => sig.t0 + (ia + p) / sig.fs);
    const diffs = tp.slice(1).map((t, k) => t - tp[k]).sort((a, b) => a - b);
    const half = diffs.length ? diffs[diffs.length >> 1] / 2 : s.repMinS / 2;
    const bounds = [tp[0] - half, ...tp.slice(1).map((t, k) => (t + tp[k]) / 2), tp[tp.length - 1] + half].map((t) => Math.min(g.b, Math.max(g.a, t)));
    tp.forEach((t, k) => reps.push({ seg: i, segLabel: g.label, k: k + 1, a: bounds[k], b: bounds[k + 1], peak: t }));
  }
  return reps;
}

function onsetOf(t0: number, fs: number, env: Float64Array, thr: number, a: number, b: number, minS: number): { t: number | null; status: string } {
  const ia = Math.max(0, Math.round((a - t0) * fs)), ib = Math.min(env.length, Math.round((b - t0) * fs));
  if (ib <= ia) return { t: null, status: "sin_datos" };
  const nMin = Math.max(1, Math.round(minS * fs));
  let allAbove = true;
  for (let i = ia; i < Math.min(ib, ia + nMin); i++) if (env[i] <= thr) { allAbove = false; break; }
  if (allAbove) return { t: null, status: "activo_al_inicio" };
  let run = 0;
  for (let i = ia; i < ib; i++) {
    run = env[i] > thr ? run + 1 : 0;
    if (run >= nMin) return { t: t0 + (i - nMin + 1) / fs, status: "ok" };
  }
  return { t: null, status: "sin_cruce" };
}

export function analyze(sig: Signal, segs: Segment[], s: Settings, proc: Processed[]): Result {
  const warnings: string[] = [];
  const reps = detectReps(sig, proc, segs, s);
  if (!segs.some((g) => g.role === "task")) warnings.push("No hay etapas de tarea: las repeticiones se buscan en toda la grabación.");
  if (!reps.length) warnings.push("No se detectaron repeticiones: baja la altura relativa o la separación mínima.");
  const band: [number, number] = [s.filter.low ?? 0, Math.min(s.filter.high, 0.45 * sig.fs)];
  const rest = segs.find((g) => g.role === "rest");
  const mvc = segs.find((g) => g.role === "mvc");

  const refs: Result["refs"] = {};
  const notes = new Map<string, string[]>(); // Mismo aviso en varios canales → una sola línea
  const repRows: RepRow[] = [];
  for (const p of proc) {
    // Referencias de normalización
    const rowsCh = reps.map((r) => {
      const st = rmsStats(p.rms, r.a, r.b), y = slice(p.y, sig, r.a, r.b), f = spectralFreqs(y, sig.fs, band);
      let envPeak = 0; for (const v of slice(p.env, sig, r.a, r.b)) envPeak = Math.max(envPeak, v);
      return { r, st, f, iemg: iemg(y, sig.fs), envPeak };
    });
    const peaks = rowsCh.map((x) => x.st.max).filter(Number.isFinite);
    let mvcVal = NaN;
    if (mvc) { const a = mvc.a + s.mvcEdgeS, b = mvc.b - s.mvcEdgeS; mvcVal = rmsStats(p.rms, b > a ? a : mvc.a, b > a ? b : mvc.b).max; }
    let maxRms = 0; for (const v of p.rms.v) maxRms = Math.max(maxRms, v);
    const cand: Record<NormMethod, number> = { mvc: mvcVal, max_rms: maxRms, mean_peaks: peaks.length ? peaks.reduce((a, b) => a + b, 0) / peaks.length : NaN };
    let method = s.norm, note: string | undefined;
    const NAME: Record<NormMethod, string> = { mvc: "etapa de CVM", max_rms: "RMS máximo", mean_peaks: "repeticiones" };
    if (!Number.isFinite(cand[method])) { note = `no hay ${NAME[method]} para normalizar: se usa el RMS máximo`; method = "max_rms"; }
    else if (method === "mvc" && peaks.some((v) => v > cand.mvc * 1.2)) note = "algunas repeticiones superan en > 20 % a la CVM: la CVM pudo no ser máxima";
    refs[p.name] = { method, value: cand[method], note };
    if (note) notes.set(note, [...(notes.get(note) ?? []), p.name]);

    // Inicio de la activación: umbral = media + k·DE de la envolvente en reposo
    let thr = NaN;
    if (rest) {
      const e = slice(p.envOnset, sig, rest.a, rest.b);
      const m = e.reduce((a, b) => a + b, 0) / (e.length || 1);
      thr = m + s.onsetK * Math.sqrt(e.reduce((a, b) => a + (b - m) ** 2, 0) / (e.length || 1));
    }
    for (const x of rowsCh) {
      const o = Number.isFinite(thr) ? onsetOf(sig.t0, sig.fs, p.envOnset, thr, x.r.a, x.r.b, s.onsetMinMs / 1000) : { t: null, status: "sin_reposo" };
      repRows.push({ rep: x.r, ch: p.name, rmsMean: x.st.mean, rmsMax: x.st.max, pct: (100 * x.st.max) / refs[p.name].value, mdf: x.f.mdf, mnf: x.f.mnf,
        iemg: x.iemg, envPeak: x.envPeak, onset: o.t, onsetStatus: o.status });
    }
  }
  for (const [note, chs] of notes) warnings.push(`${chs.length === proc.length && chs.length > 1 ? "Todos los canales" : chs.join(", ")}: ${note}.`);
  if (!rest) warnings.push("Sin etapa de reposo: no se calcula el inicio de la activación.");

  const segRows: SegRow[] = segs.flatMap((g) => proc.map((p) => {
    const st = rmsStats(p.rms, g.a, g.b), y = slice(p.y, sig, g.a, g.b), f = spectralFreqs(y, sig.fs, band);
    return { seg: g, ch: p.name, rmsMean: st.mean, rmsMax: st.max, mdf: f.mdf, mnf: f.mnf, iemg: iemg(y, sig.fs), pct: (100 * st.mean) / refs[p.name].value };
  }));

  // Fases de la repetición: tercios, RMS medio de la señal en cada tercio como % de la referencia
  const phases: PhaseRow[] = [];
  if (s.phases && reps.length) {
    const names = ["Inicio", "Pico", "Recuperación"];
    for (const p of proc) names.forEach((ph, k) => {
      const v = reps.map((r) => {
        const d = r.b - r.a, y = slice(p.y, sig, r.a + (d * k) / 3, r.a + (d * (k + 1)) / 3);
        return y.length ? (100 * Math.sqrt(y.reduce((a, b) => a + b * b, 0) / y.length)) / refs[p.name].value : NaN;
      }).filter(Number.isFinite);
      const m = v.reduce((a, b) => a + b, 0) / (v.length || 1);
      phases.push({ ch: p.name, phase: ph, mean: m, sd: Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / Math.max(1, v.length - 1)), n: v.length });
    });
  }

  // Co-contracción (Falconer y Winter): 2·∫min(A,B) / ∫(A+B) × 100, con envolventes normalizadas
  const cci = proc.length >= 2 ? reps.map((r) => {
    const A = slice(proc[0].env, sig, r.a, r.b), B = slice(proc[1].env, sig, r.a, r.b);
    const ra = refs[proc[0].name].value, rb = refs[proc[1].name].value;
    let mn = 0, sum = 0;
    for (let i = 0; i < A.length; i++) { const a = A[i] / ra, b = B[i] / rb; mn += Math.min(a, b); sum += a + b; }
    return { rep: r, value: sum > 0 ? (200 * mn) / sum : NaN };
  }) : [];

  return { proc, reps, repRows, segRows, refs, phases, cci, warnings };
}

/** Co-contracción entre dos canales cualesquiera, por repetición. */
export function cciFor(sig: Signal, res: Result, i: number, j: number): { rep: Rep; value: number }[] {
  const A0 = res.proc[i], B0 = res.proc[j];
  if (!A0 || !B0 || i === j) return [];
  const ra = res.refs[A0.name].value, rb = res.refs[B0.name].value;
  return res.reps.map((r) => {
    const A = slice(A0.env, sig, r.a, r.b), B = slice(B0.env, sig, r.a, r.b);
    let mn = 0, sum = 0;
    for (let k = 0; k < A.length; k++) { const a = A[k] / ra, b = B[k] / rb; mn += Math.min(a, b); sum += a + b; }
    return { rep: r, value: sum > 0 ? (200 * mn) / sum : NaN };
  });
}

/** Recta de mínimos cuadrados (pendiente por unidad de x, intercepto y r). */
export function linfit(x: number[], y: number[]) {
  const n = x.length; if (n < 3) return null;
  const mx = x.reduce((a, b) => a + b, 0) / n, my = y.reduce((a, b) => a + b, 0) / n;
  let sxy = 0, sxx = 0, syy = 0;
  for (let i = 0; i < n; i++) { sxy += (x[i] - mx) * (y[i] - my); sxx += (x[i] - mx) ** 2; syy += (y[i] - my) ** 2; }
  const slope = sxy / sxx;
  return { slope, intercept: my - slope * mx, r: sxy / Math.sqrt(sxx * syy) };
}
