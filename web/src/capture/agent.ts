/** Cliente del agente local (python -m emgthermo.agent). Solo existe en la computadora del laboratorio. */

const KEY_URL = "agent_url";
const KEY_TOKEN = "agent_token";
export const DEFAULT_URL = "http://127.0.0.1:8765";

export const agentUrl = () => localStorage.getItem(KEY_URL) || DEFAULT_URL;
export const agentToken = () => localStorage.getItem(KEY_TOKEN) || "";
export const saveAgent = (url: string, token: string) => {
  localStorage.setItem(KEY_URL, url.replace(/\/+$/, ""));
  localStorage.setItem(KEY_TOKEN, token.trim());
};
export const forgetToken = () => localStorage.removeItem(KEY_TOKEN);

export class AgentError extends Error {
  constructor(msg: string, public status = 0) { super(msg); }
}

async function call<T>(method: string, path: string, body?: unknown, form?: FormData): Promise<T> {
  let r: Response;
  try {
    r = await fetch(agentUrl() + path, {
      method,
      headers: { "X-Agent-Token": agentToken(), ...(body !== undefined ? { "Content-Type": "application/json" } : {}) },
      body: form ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
  } catch {
    throw new AgentError("No hay conexión con el agente local", 0);
  }
  const data = await r.json().catch(() => ({}));
  if (!r.ok) throw new AgentError(typeof data.detail === "string" ? data.detail : `Error ${r.status}`, r.status);
  return data as T;
}

/** ¿Hay un agente escuchando? No requiere token. */
export async function detectAgent(): Promise<boolean> {
  try {
    const r = await fetch(agentUrl() + "/api/health", { method: "GET" });
    const d = await r.json();
    return d.agent === "emg-termo";
  } catch {
    return false;
  }
}

export interface Ev { t_s: number; event: string; detail: string }
export interface Status {
  phase: "idle" | "connected" | "recording";
  previewing?: boolean;
  session?: string; subject?: string; elapsed_s?: number; simulated?: boolean; armed?: boolean;
  device?: { fw?: string; ver?: string; fs_hz?: number; n_ch?: number };
  open?: Record<string, number>;
  events?: Ev[];
  recording?: { frames: number; lost_frames: number; loss_pct: number; max_gap_ms: number; bad_frames: number; flags: string[] };
  node?: { rssi?: number; overruns?: number; send_errors?: number };
  finished?: { session: string; recorded: boolean; qc: string | null; recording?: { loss_pct: number; frames: number } } | null;
  protocol?: Template | null;
}

export type Role = "rest" | "mvc" | "task" | "pause" | "recovery" | "other";
export interface TStage { event: string; label: string; duration_s: number | null; role: Role; max_reps?: number }
export interface TMoment { name: string; when: string; at?: { stage: string; pos: "before" | "after" } }
/** Plantilla de protocolo (config/protocols/*.yaml). «libre» no tiene etapas ni momentos. */
export interface Template { id: string; name: string; description: string; builtin: boolean; stages: TStage[]; thermal: TMoment[] }
export interface SessionItem { name: string; subject: string; created: string | null; thermal_files: number; processed: boolean; qc: string | null }
export interface Capture { file: string; jpg: string | null; moment: string; view: string; note: string; has_preview: boolean; stem: string }
export interface Job { id: string; label: string; state: "running" | "done" | "error"; log: string }
export interface Roi { name: string; type: string; x?: number; y?: number; w?: number; h?: number; _comment?: string }

export interface Meta {
  participant: { sex: string | null; age: number | null; evaluated_leg: string | null; injury: string | null; notes: string | null };
  conditions: { room_temp_c: number | null; humidity_pct: number | null; camera_distance_m: number | null; emissivity: number | null; reflected_temp_c: number | null; notes: string | null };
}

export const api = {
  auth: () => call<{ ok: boolean }>("GET", "/api/auth"),
  status: () => call<Status>("GET", "/api/status"),
  connect: (subject: string, host: string, sim: boolean, protocol: string) =>
    call<Status>("POST", "/api/connect", { subject, host: host || null, sim, protocol }),
  protocols: () => call<Template[]>("GET", "/api/protocols"),
  saveProtocol: (t: Template) => call<Template>("PUT", `/api/protocols/${encodeURIComponent(t.id)}`, t),
  deleteProtocol: (id: string) => call<{ ok: boolean }>("DELETE", `/api/protocols/${encodeURIComponent(id)}`),
  arm: () => call<{ means: number[]; warnings: string[] }>("POST", "/api/arm"),
  start: () => call<Status>("POST", "/api/start"),
  previewStart: () => call<Status>("POST", "/api/preview/start"),
  previewStop: () => call<Status>("POST", "/api/preview/stop"),
  toggle: (stage: string) => call<Status>("POST", "/api/toggle", { stage }),
  event: (name: string, detail = "") => call<Status>("POST", "/api/event", { name, detail }),
  finish: () => call<Status>("POST", "/api/finish"),
  sessions: () => call<SessionItem[]>("GET", "/api/sessions"),
  meta: (s: string) => call<Meta>("GET", `/api/sessions/${encodeURIComponent(s)}/meta`),
  saveMeta: (s: string, m: Partial<Meta>) => call<Meta>("PUT", `/api/sessions/${encodeURIComponent(s)}/meta`, m),
  thermal: (s: string) => call<{ captures: Capture[]; moments: string[]; views: string[] }>("GET", `/api/sessions/${encodeURIComponent(s)}/thermal`),
  upload: (s: string, files: File[]) => {
    const fd = new FormData();
    files.forEach((f) => fd.append("files", f));
    return call<{ saved: string[]; captures: Capture[] }>("POST", `/api/sessions/${encodeURIComponent(s)}/thermal`, undefined, fd);
  },
  assign: (s: string, stem: string, moment: string, view: string, note = "") =>
    call<{ captures: Capture[] }>("PUT", `/api/sessions/${encodeURIComponent(s)}/thermal/${encodeURIComponent(stem)}`, { moment, view, note }),
  rois: () => call<{ views: Record<string, { rois: Roi[] }> }>("GET", "/api/rois"),
  saveRois: (views: Record<string, { rois: Roi[] }>) => call<{ changed: number }>("PUT", "/api/rois", { views }),
  analyzeThermal: (s: string) => call<{ job: string }>("POST", `/api/sessions/${encodeURIComponent(s)}/thermal/analyze`),
  process: (s: string) => call<{ job: string }>("POST", `/api/sessions/${encodeURIComponent(s)}/process`),
  publish: (s: string) => call<{ job: string }>("POST", `/api/sessions/${encodeURIComponent(s)}/publish`),
  job: (id: string) => call<Job>("GET", `/api/jobs/${id}`),
  previewUrl: (s: string, stem: string, bust: number) =>
    `${agentUrl()}/api/sessions/${encodeURIComponent(s)}/preview/${encodeURIComponent(stem)}.png?token=${encodeURIComponent(agentToken())}&v=${bust}`,
  liveUrl: () => agentUrl().replace(/^http/, "ws") + `/api/live?token=${encodeURIComponent(agentToken())}`,
};

/** Espera a que termine un trabajo del agente, avisando del estado mientras corre. */
export async function waitJob(id: string, onUpdate: (j: Job) => void): Promise<Job> {
  for (;;) {
    const j = await api.job(id);
    onUpdate(j);
    if (j.state !== "running") return j;
    await new Promise((r) => setTimeout(r, 800));
  }
}
