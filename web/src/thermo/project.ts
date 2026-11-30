/** Guardar y reabrir un análisis de la página Analizar.
 *
 *  Un archivo .emgtermo es un JSON comprimido con gzip que guarda los archivos originales (señal, eventos,
 *  termogramas) y todo lo que el usuario ajustó: mapeo de columnas, etapas, ajustes, ROI, nombres,
 *  alineación manual, calibración por color y tiempos de sincronización. Al abrirlo se vuelve a calcular
 *  todo con el mismo código, así que los resultados son idénticos. No sale del navegador. */
import type { Segment, Settings } from "../emg/analysis";
import type { Mapping } from "../emg/importer";
import type { Shape } from "./core";
import type { ColorCalib } from "./sources";

export interface SavedFile { name: string; type: string; lastModified: number; data: string } // data en base64
export interface TermoState {
  files: File[]; align: boolean; refId: string; shapes: Shape[];
  images: { id: string; label: string; manual?: { dx: number; dy: number }; color?: ColorCalib }[];
}
export interface EmgState { signal: File; events: File | null; mapping: Mapping; segs: Segment[]; settings: Settings }
export type Mode = "termo" | "emg" | "ambos";
export interface Project { mode: Mode; termo?: TermoState; emg?: EmgState; sync?: Record<string, number | null> }

type Saved<T> = Omit<T, "files" | "signal" | "events"> & Record<string, unknown>;
interface ProjectJson {
  app: "emg-termo"; version: 1; saved: string; mode: Mode; files: SavedFile[];
  termo?: Saved<TermoState> & { files: string[] }; emg?: Saved<EmgState> & { signal: string; events: string | null };
  sync?: Record<string, number | null>;
}

const toB64 = async (f: File) => {
  const b = new Uint8Array(await f.arrayBuffer());
  let s = "";
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
};
const fromB64 = (x: SavedFile) => {
  const bin = atob(x.data), b = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) b[i] = bin.charCodeAt(i);
  return new File([b], x.name, { type: x.type, lastModified: x.lastModified });
};
const key = (f: File) => `${f.name}|${f.size}|${f.lastModified}`;

export async function saveProject(p: Project): Promise<Blob> {
  const all = new Map<string, File>();
  for (const f of [...(p.termo?.files ?? []), ...(p.emg ? [p.emg.signal, ...(p.emg.events ? [p.emg.events] : [])] : [])]) all.set(key(f), f);
  const files: SavedFile[] = [];
  for (const f of all.values()) files.push({ name: f.name, type: f.type, lastModified: f.lastModified, data: await toB64(f) });
  const json: ProjectJson = {
    app: "emg-termo", version: 1, saved: new Date().toISOString(), mode: p.mode, files, sync: p.sync,
    termo: p.termo && { ...p.termo, files: p.termo.files.map(key) },
    emg: p.emg && { ...p.emg, signal: key(p.emg.signal), events: p.emg.events ? key(p.emg.events) : null },
  };
  const stream = new Blob([JSON.stringify(json)]).stream().pipeThrough(new CompressionStream("gzip"));
  return new Response(stream).blob();
}

export async function openProject(file: File): Promise<Project & { saved: string }> {
  let text: string;
  try { text = await new Response(file.stream().pipeThrough(new DecompressionStream("gzip"))).text(); }
  catch { text = await file.text(); } // Por si se guardó sin comprimir
  const j = JSON.parse(text) as ProjectJson;
  if (j.app !== "emg-termo") throw new Error("no es un análisis de EMG-Termo");
  if (j.version !== 1) throw new Error(`versión ${j.version} no compatible`);
  const byKey = new Map(j.files.map((x) => { const f = fromB64(x); return [key(f), f] as const; }));
  const get = (k: string) => { const f = byKey.get(k); if (!f) throw new Error(`falta el archivo ${k.split("|")[0]}`); return f; };
  return {
    mode: j.mode, saved: j.saved, sync: j.sync,
    termo: j.termo && { ...(j.termo as unknown as TermoState), files: j.termo.files.map(get) },
    emg: j.emg && { ...(j.emg as unknown as EmgState), signal: get(j.emg.signal), events: j.emg.events ? get(j.emg.events) : null },
  };
}

export function downloadBlob(blob: Blob, name: string) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
