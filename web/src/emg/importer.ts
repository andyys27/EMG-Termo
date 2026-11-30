/** Lectura de CSV de EMG de cualquier equipo: separador y decimal automáticos, mapeo de columnas y escala. */
import type { Role, Segment, Signal } from "./analysis";

export interface Table { head: string[]; cols: Float64Array[]; rows: number; meta: string[] }
export type Unit = "mV" | "uV" | "V" | "counts";
export interface Mapping {
  time: number | null; timeUnit: "s" | "ms" | "us"; fs: number;
  channels: { col: number; name: string }[]; unit: Unit; mvPerCount: number; removeOffset: boolean; preset?: string;
  fsGuessed?: boolean; // La frecuencia no viene en el archivo: hay que confirmarla
}

const splitter = (sep: string) => (l: string) => {
  if (sep === " ") return l.trim().split(/\s+/);
  if (!l.includes('"')) return l.split(sep).map((v) => v.trim());
  const out: string[] = []; let cur = "", q = false; // Campos entre comillas (pueden traer el separador)
  for (const ch of l) { if (ch === '"') q = !q; else if (ch === sep && !q) { out.push(cur.trim()); cur = ""; } else cur += ch; }
  return [...out, cur.trim()];
};

/** Tabla numérica de cualquier exportación: salta metadatos y comentarios (#, %, //) del inicio, detecta
 *  separador, decimal y encabezado. Los metadatos se guardan para reconocer el equipo y su frecuencia. */
export function parseTable(text: string): Table {
  const all = text.replace(/^\uFEFF/, "").split(/\r?\n/);
  const meta: string[] = [];
  const lines: string[] = [];
  for (const l of all) {
    if (!l.trim()) continue;
    if (/^\s*(#|%|\/\/)/.test(l)) meta.push(l); else lines.push(l);
  }
  if (lines.length < 3) throw new Error("el archivo tiene muy pocas líneas");
  const isNum = (v: string) => v !== "" && Number.isFinite(Number(v.replace(",", ".")));
  // Inicio del bloque de datos: primera línea desde la que 10 seguidas tienen el mismo número de campos
  // y la mayoría numéricos (los metadatos sin comentar de Delsys o Noraxon quedan antes)
  let sep = "", start = -1;
  for (const c of [",", ";", "\t", " "]) {
    const sp = splitter(c);
    for (let i = 0; i < Math.min(lines.length - 10, 400); i++) {
      const n = sp(lines[i]).length;
      if (n < 2) continue;
      let ok = true;
      for (let k = i; k < i + 10 && ok; k++) { const f = sp(lines[k]); ok = f.length === n && f.filter(isNum).length >= n * 0.6; }
      if (ok) { if (start < 0 || i < start || (i === start && n > splitter(sep)(lines[start]).length)) { sep = c; start = i; } break; }
    }
  }
  if (start < 0) throw new Error("no se encontró un bloque de datos numéricos con columnas");
  const split = splitter(sep);
  const n = split(lines[start]).length;
  const num = (v: string) => (v === "" ? NaN : Number(sep !== "," ? v.replace(",", ".") : v));
  // Encabezado: la línea anterior con el mismo número de campos y texto
  const prev = start > 0 ? split(lines[start - 1]) : null;
  const head = prev && prev.length === n && prev.some((v) => !isNum(v)) ? prev.map((h, i) => h || `col${i + 1}`) : Array.from({ length: n }, (_, i) => `col${i + 1}`);
  for (const l of lines.slice(0, Math.max(0, start - (prev && head[0] === prev[0] ? 1 : 0)))) meta.push(l);
  const body = lines.slice(start);
  const cols = head.map(() => new Float64Array(body.length));
  let bad = 0;
  body.forEach((l, r) => { const v = split(l); for (let c = 0; c < n; c++) { const x = num(v[c] ?? ""); cols[c][r] = x; if (Number.isNaN(x)) bad++; } });
  if (bad > body.length * n * 0.5) throw new Error("la mayoría de los valores no son números");
  return { head, cols, rows: body.length, meta };
}

const unitFromName = (h: string): Unit | null => /(µv|uv|microv)/i.test(h) ? "uV" : /\bmv\b|\(mv\)|\[mv\]|_mv\b/i.test(h) ? "mV" : /\(v\)|\[v\]|_v\b|\bvolts?\b/i.test(h) ? "V" : null;
const NOT_EMG = /^(flags?|seq|nseq|index|idx|sample( index)?|muestra|event|marker|trigger|timestamp( \(formatted\))?|time ?stamp|other|analog|digital|accel.*|aux.*|i\d|o\d|battery|label|x\[s\]|time|tiempo)$/i;

/** Propuesta inicial de mapeo. Reconoce EMG-Termo, OpenSignals (BITalino/biosignalsplux), OpenBCI,
 *  Delsys y exportaciones genéricas (unidad tomada del nombre de la columna). */
export function guessMapping(t: Table): Mapping {
  const h = t.head.map((x) => x.toLowerCase().trim());
  const metaText = t.meta.join("\n");
  const fsMeta = (() => {
    const j = metaText.match(/"sampling rate"\s*:\s*([\d.]+)/i) ?? metaText.match(/(?:sample|sampling)[ _]?(?:rate|frequency)\D{0,12}([\d.]+)/i) ?? metaText.match(/([\d.]+)\s*(?:Hz|sps)\b/i);
    return j ? Number(j[1]) : null;
  })();
  const valid = (i: number) => { const c = t.cols[i]; let fin = 0, mn = Infinity, mx = -Infinity; for (let k = 0; k < Math.min(c.length, 5000); k++) if (Number.isFinite(c[k])) { fin++; mn = Math.min(mn, c[k]); mx = Math.max(mx, c[k]); } return fin > 10 && mx > mn; };

  if (h[0] === "t_us" && h.includes("ch1")) {
    // Sumas de 8 conversiones de 12 bits; escala nominal 3.1 V / 4095 / ganancia 107 (config/devices.yaml)
    const chans = h.map((x, i) => ({ x, i })).filter(({ x }) => /^ch\d+$/.test(x)).map(({ x, i }) => ({ col: i, name: x }));
    // Frecuencia nominal del nodo (session.json fs_hz): el reloj del ESP32 deriva ~0.15 % respecto a la PC
    const est = estimateFs(t.cols[0], 1e-6) ?? 2000, nominal = [500, 1000, 2000, 4000].find((f) => Math.abs(est - f) / f < 0.02);
    return { time: 0, timeUnit: "us", fs: nominal ?? est, channels: chans, unit: "counts",
      mvPerCount: (3.1 / 4095 / 107) * 1e3 / 8, removeOffset: true, preset: "EMG-Termo (emg_raw.csv): sumas de 8 conversiones, escala nominal 3.1 V/4095/ganancia 107" };
  }
  if (/opensignals/i.test(metaText)) {
    // BITalino: EMG(mV) = (ADC/2^n − ½)·VCC/G·1000, VCC = 3.3 V, G = 1009; n = 10 bits en A1–A4
    const json = (() => { try { const m = metaText.match(/\{[\s\S]*\}/); const o = m ? JSON.parse(m[0].replace(/^#\s*/gm, "")) : null; return o ? (Object.values(o)[0] as Record<string, unknown>) : null; } catch { return null; } })();
    if (Array.isArray(json?.column) && (json!.column as string[]).length === t.head.length) {
      t.head = (json!.column as string[]).map(String); h.splice(0, h.length, ...t.head.map((x) => x.toLowerCase()));
    }
    const bits = Array.isArray(json?.resolution) ? Number((json!.resolution as number[]).at(-1)) || 10 : 10;
    const plux = /plux/i.test(metaText) && !/bitalino/i.test(metaText);
    const vcc = plux ? 3 : 3.3, g = plux ? 1000 : 1009;
    const chans = h.map((x, i) => ({ x, i })).filter(({ x, i }) => /^a\d+$/.test(x) && valid(i)).map(({ x, i }) => ({ col: i, name: x.toUpperCase() }));
    return { time: null, timeUnit: "s", fs: Number(json?.["sampling rate"]) || fsMeta || 1000, channels: chans, unit: "counts",
      mvPerCount: (vcc / g / 2 ** bits) * 1000, removeOffset: true, preset: `OpenSignals (${plux ? "biosignalsplux" : "BITalino"}): ADC de ${bits} bits, sensor EMG con ganancia ${g}` };
  }
  if (/openbci/i.test(metaText) || h.some((x) => /^exg channel/.test(x))) {
    const chans = h.map((x, i) => ({ x, i })).filter(({ x, i }) => /exg channel/.test(x) && valid(i)).map(({ x, i }) => ({ col: i, name: t.head[i].replace(/exg channel /i, "CH") }));
    const ti = h.findIndex((x) => x === "timestamp");
    return { time: ti >= 0 ? ti : null, timeUnit: "s", fs: fsMeta ?? (ti >= 0 ? estimateFs(t.cols[ti], 1) : null) ?? 250, channels: chans, unit: "uV", mvPerCount: 1, removeOffset: true,
      preset: "OpenBCI (GUI): canales EXG en µV" };
  }
  // Delsys y similares: columnas de tiempo por canal («X[s]») intercaladas
  const delsys = /delsys|trigno/i.test(metaText) || h.filter((x) => /^x\s*\[s\]$/.test(x)).length >= 1;
  const ti = h.findIndex((x) => /^(x\s*\[s\]|t|time|tiempo|t_s|t_ms|t_us|seconds|segundos|timestamp|time \(s\)|time_s)$/.test(x) || /^(time|tiempo)\b/.test(x));
  const tUnit: Mapping["timeUnit"] = ti >= 0 && /ms\b|\(ms\)|_ms/.test(h[ti]) ? "ms" : ti >= 0 && /(us|µs)\b|_us/.test(h[ti]) ? "us" : "s";
  const scale = tUnit === "ms" ? 1e-3 : tUnit === "us" ? 1e-6 : 1;
  const chans = t.head.map((name, i) => ({ col: i, name })).filter(({ col, name }) => col !== ti && !NOT_EMG.test(name.trim()) && valid(col)
    && !(/^x\s*\[s\]$/i.test(name.trim())));
  const emgFirst = chans.filter(({ name }) => /emg/i.test(name));
  const use = (emgFirst.length ? emgFirst : chans).slice(0, 32);
  const unit = unitFromName(t.head[use[0]?.col ?? 0]) ?? (delsys ? "V" : "mV");
  // «R VASTUS LATERALIS: EMG 1 (V)» → «R VASTUS LATERALIS»; «M1 (uV)» → «M1»
  const clean = (n: string) => n.replace(/\s*[([][^)\]]*[)\]]\s*/g, " ").replace(/:\s*EMG\s*\d+\s*$/i, "").replace(/\s+/g, " ").trim().slice(0, 24) || n;
  const fsEst = fsMeta ?? (ti >= 0 ? estimateFs(t.cols[ti], scale) : null);
  return { time: ti >= 0 ? ti : null, timeUnit: tUnit, fs: fsEst ?? 1000, fsGuessed: fsEst === null,
    channels: use.map((c) => ({ ...c, name: clean(c.name) })), unit, mvPerCount: 1, removeOffset: true,
    preset: delsys ? "Delsys (columnas de tiempo por canal)" : undefined };
}

export function estimateFs(t: Float64Array, scale: number): number | null {
  const n = Math.min(t.length - 1, 5000);
  if (n < 2) return null;
  const d: number[] = [];
  for (let i = 0; i < n; i++) d.push((t[i + 1] - t[i]) * scale);
  d.sort((a, b) => a - b);
  // Media de los intervalos centrales (sin huecos): conserva frecuencias no enteras (Delsys 1925.926 Hz)
  // Sin huecos, el tramo completo da el intervalo exacto aunque los tiempos vengan redondeados
  const med = d[d.length >> 1], gaps = d[d.length - 1] > 1.5 * med;
  const dt = gaps ? med : ((t[n] - t[0]) * scale) / n;
  if (!(dt > 0)) return null;
  const f = 1 / dt;
  return Math.abs(f - Math.round(f)) < 0.01 * Math.max(1, f / 1000) ? Math.round(f) : Math.round(f * 1000) / 1000;
}

const SCALE: Record<Unit, number> = { mV: 1, uV: 1e-3, V: 1e3, counts: 1 };

/** Aplica el mapeo: señales en mV, tiempo desde 0. Avisa de huecos en la columna de tiempo. */
export function buildSignal(t: Table, m: Mapping): { sig: Signal; warnings: string[]; tAbs0: number } {
  const warnings: string[] = [];
  if (!m.channels.length) throw new Error("elige al menos un canal");
  if (!(m.fs > 0)) throw new Error("frecuencia de muestreo no válida");
  let tAbs0 = 0;
  if (m.time !== null) {
    const tc = t.cols[m.time], sc = m.timeUnit === "ms" ? 1e-3 : m.timeUnit === "us" ? 1e-6 : 1;
    tAbs0 = tc[0] * sc;
    let gaps = 0;
    for (let i = 1; i < tc.length; i++) if ((tc[i] - tc[i - 1]) * sc > 2.5 / m.fs) gaps++;
    if (gaps) warnings.push(`${gaps} huecos en la columna de tiempo (muestras perdidas): se analiza como si fuera continua a ${m.fs} Hz`);
  }
  const channels = m.channels.map(({ col, name }) => {
    const src = t.cols[col], f = m.unit === "counts" ? m.mvPerCount : SCALE[m.unit];
    const x = new Float64Array(src.length);
    let nan = 0;
    for (let i = 0; i < src.length; i++) { const v = src[i]; if (Number.isFinite(v)) x[i] = v * f; else { x[i] = i ? x[i - 1] : 0; nan++; } }
    if (nan) warnings.push(`${name}: ${nan} valores vacíos se rellenaron con el anterior`);
    if (m.removeOffset) { const med = Float64Array.from(x).sort()[x.length >> 1]; for (let i = 0; i < x.length; i++) x[i] -= med; }
    return { name, raw: x };
  });
  return { sig: { fs: m.fs, t0: 0, channels }, warnings, tAbs0 };
}

const roleOf = (ev: string): Role => /^(REST|REPOSO|BASE)/.test(ev) ? "rest" : /^(MVC|CVM)/.test(ev) ? "mvc"
  : /^(SERIE|TAREA|TASK|SET|SERIES)/.test(ev) ? "task" : /^(PAUSA|PAUSE|DESCANSO)/.test(ev) ? "pause" : /^(RECOVERY|RECUP|ENFRIA)/.test(ev) ? "recovery" : "other";

/** Etapas desde un CSV de eventos: EMG-Termo (t_pc_s, event con _START/_END; el cero es EMG_START) o
 *  genérico (tiempo en s desde el inicio, etiqueta; o inicio, fin, etiqueta). */
export interface Marker { label: string; t: number }

/** Marcas sueltas (sin _START/_END), p. ej. THERMAL_T1, en el mismo tiempo que las etapas. */
export function parseMarkers(text: string): Marker[] {
  const t = text.replace(/^\uFEFF/, "").split(/\r?\n/).filter((l) => l.trim());
  const sep = t[0].includes(";") ? ";" : t[0].includes("\t") ? "\t" : ",";
  const head = t[0].split(sep).map((x) => x.trim().toLowerCase());
  const rows = t.slice(1).map((l) => l.split(sep).map((x) => x.trim()));
  const ti = head.findIndex((h) => /^(t_s|t_pc_s|t|time|tiempo|inicio|start)$/.test(h)), ei = head.findIndex((h) => /^(event|evento|label|etiqueta|marca|nombre)$/.test(h));
  if (ti < 0 || ei < 0 || head.some((h) => /^(fin|end|t_end)$/.test(h))) return [];
  const num = (v: string) => Number(v.replace(",", "."));
  let zero = 0;
  if (head[ti] === "t_pc_s") { const s = rows.find((r) => r[ei] === "EMG_START"); zero = s ? num(s[ti]) : num(rows[0][ti]); }
  return rows.filter((r) => !/_(START|END)$/.test(r[ei]) && Number.isFinite(num(r[ti]))).map((r) => ({ label: r[ei], t: num(r[ti]) - zero }));
}

export function parseEvents(text: string): Segment[] {
  const t = text.replace(/^﻿/, "").split(/\r?\n/).filter((l) => l.trim());
  const sep = t[0].includes(";") ? ";" : t[0].includes("\t") ? "\t" : ",";
  const head = t[0].split(sep).map((x) => x.trim().toLowerCase());
  const rows = t.slice(1).map((l) => l.split(sep).map((x) => x.trim()));
  const ti = head.findIndex((h) => /^(t_s|t_pc_s|t|time|tiempo|inicio|start)$/.test(h));
  const ei = head.findIndex((h) => /^(event|evento|label|etiqueta|marca|nombre)$/.test(h));
  const fi = head.findIndex((h) => /^(fin|end|t_end)$/.test(h));
  if (ti < 0 || ei < 0) throw new Error("el CSV de eventos necesita columnas de tiempo (t_s, t_pc_s, tiempo) y de evento (event, etiqueta)");
  const num = (v: string) => Number(v.replace(",", "."));
  if (fi >= 0) return rows.map((r) => ({ label: r[ei], role: roleOf(r[ei].toUpperCase()), a: num(r[ti]), b: num(r[fi]) })).filter((s) => s.b > s.a);
  let zero = 0;
  if (head[ti] === "t_pc_s") { const s = rows.find((r) => r[ei] === "EMG_START"); zero = s ? num(s[ti]) : num(rows[0][ti]); }
  const open = new Map<string, number>(), count = new Map<string, number>(), out: Segment[] = [];
  for (const r of rows.sort((a, b) => num(a[ti]) - num(b[ti]))) {
    const ev = r[ei], tt = num(r[ti]) - zero;
    if (/_START$/.test(ev) && !/^(EMG|PREP|CLOCK_SYNC)_/.test(ev)) open.set(ev.slice(0, -6), tt);
    else if (/_END$/.test(ev) && open.has(ev.slice(0, -4))) {
      const stem = ev.slice(0, -4), a = open.get(stem)!; open.delete(stem);
      const n = (count.get(stem) ?? 0) + 1; count.set(stem, n);
      if (tt > a) out.push({ label: n > 1 ? `${stem} #${n}` : stem, role: roleOf(stem), a, b: tt });
    }
  }
  if (!out.length) throw new Error("no se encontraron etapas con <NOMBRE>_START y <NOMBRE>_END, ni columnas inicio/fin");
  return out;
}
