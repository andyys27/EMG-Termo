export type Muscle = string;
export interface StageMuscle { rms_mv: number; rms_max_mv: number; pct: number; mdf_hz: number }
export type Role = "rest" | "mvc" | "task" | "pause" | "recovery" | "other";
export interface Stage { id: string; label: string; role?: Role; t0: number; t1: number; muscles: Record<string, StageMuscle> }
export interface Box { n: number; mean?: number; sd?: number; q1?: number; median?: number; q3?: number; lo?: number; hi?: number; values?: number[] }
export interface CurvePoint { pct: number; mean: number; sd: number }
export interface FatigueSeries { series: number; mean: number; sd: number; slope: number; intercept: number; points: { rep: number; mdf: number }[] }
export interface Moment { id: string; when: string; t: number | null; shift_px: [number, number]; align_peak: number; skin_mean_c: number; roi: Record<string, { mean: number; delta: number }> }
export interface Session {
  subject: string; date: string; protocol_version: string; generated: string; commit: string;
  study?: { exercise: string; muscle_names: Record<string, string>; thermal_view: string | null; template: string | null };
  participant: { sex: string | null; age: number | null; evaluated_leg: string | null; injury: string | null; notes: string | null };
  conditions: { room_temp_c: number | null; humidity_pct: number | null; camera_distance_m: number | null; emissivity: number | null; reflected_temp_c: number | null; notes: string | null };
  notice: string[];
  qc: { verdict: string; duration_s: number; loss_pct: number; max_gap_ms: number; fs_hz: number; n_ch: number };
  reps: { total: number; valid: number; planned?: number | null; by_series: { series: number; total: number; valid: number; median_s: number }[]; excluded: Record<string, number>; median_duration_s: number };
  normalization: Record<string, { method: string; ref_mv: number; all_mv: Record<string, number> }>;
  crosstalk: { mode: string; k_median: number; k_p95: number; var_removed_pct: number; corr_after: { stage: string; r: number }[] };
  muscles: Muscle[];
  stages: Stage[];
  thermal_times: Record<string, number>;
  phases: string[];
  phase_box: Record<string, Record<string, Record<string, Box>>>;
  phase_mv: Record<string, Record<string, number>>;
  pattern: Record<string, Record<string, CurvePoint[]>>;
  pattern_n: Record<string, Record<string, number>>;
  fatigue: Record<string, FatigueSeries[]>;
  onset: Record<string, Record<string, number>>;
  thermal: { reference: string; rois: string[]; moments: Moment[]; repeatability_c: number;
    integration: { moment: string; stage: string | null; delta: number; rms_mv: number | null; pct: number | null; mdf_hz: number | null }[] };
  hypotheses: { id: string; text: string; result: string; data: string }[];
  observations: string[];
  limitations: { title: string; text: string }[];
  params: Record<string, string | number | number[]>;
}
