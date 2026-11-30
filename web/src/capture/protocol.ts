import type { Ev, Status } from "./agent";

/** Pasos del protocolo v2.0 en orden: termogramas antes/después de etapas, como en el lanzador. */
const BEFORE: Record<string, string> = { REST: "THERMAL_T1", MVC: "THERMAL_T3", SERIE_1: "THERMAL_T5" };
const AFTER: Record<string, string> = { REST: "THERMAL_T2", MVC: "THERMAL_T4", SERIE_3: "THERMAL_T6", RECOVERY: "THERMAL_T7" };
export const STAGE_LABEL: Record<string, string> = {
  REST: "Reposo", MVC: "CVM", PAUSA: "Descanso", SERIE_1: "Serie 1", SERIE_2: "Serie 2", SERIE_3: "Serie 3", RECOVERY: "Enfriamiento",
};

export type Step = { kind: "thermal"; event: string; label: string } | { kind: "stage"; event: string; label: string; duration_s: number };
export type StepState = { step: Step; state: "done" | "active" | "pending" };

export function buildSteps(st: Status): Step[] {
  const steps: Step[] = [];
  const th = (ev: string) => steps.push({ kind: "thermal", event: ev, label: `Termograma ${ev.replace("THERMAL_", "")}` });
  for (const s of st.stages) {
    if (BEFORE[s.event]) th(BEFORE[s.event]);
    steps.push({ kind: "stage", event: s.event, label: STAGE_LABEL[s.event] ?? s.event, duration_s: s.duration_s });
    if (AFTER[s.event]) th(AFTER[s.event]);
  }
  return steps;
}

/** Recorre los eventos ya registrados en orden y marca qué pasos están hechos o en curso. */
export function progress(steps: Step[], events: Ev[]): StepState[] {
  let i = 0;
  const find = (name: string) => {
    for (let k = i; k < events.length; k++) if (events[k].event === name) return k;
    return -1;
  };
  let blocked = false;
  return steps.map((step) => {
    if (blocked) return { step, state: "pending" as const };
    if (step.kind === "thermal") {
      const k = find(step.event);
      if (k < 0) { blocked = true; return { step, state: "pending" as const }; }
      i = k + 1;
      return { step, state: "done" as const };
    }
    const a = find(`${step.event}_START`);
    if (a < 0) { blocked = true; return { step, state: "pending" as const }; }
    i = a + 1;
    const b = find(`${step.event}_END`);
    if (b < 0) { blocked = true; return { step, state: "active" as const }; }
    i = b + 1;
    return { step, state: "done" as const };
  });
}
