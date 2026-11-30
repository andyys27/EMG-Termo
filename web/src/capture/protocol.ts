import type { Ev, Template } from "./agent";

export const ROLE_LABEL: Record<string, string> = {
  rest: "Reposo / línea base", mvc: "CVM (normalización)", task: "Tarea (se buscan repeticiones)",
  pause: "Descanso", recovery: "Recuperación", other: "Otra",
};

export type Step = { kind: "thermal"; event: string; label: string } | { kind: "stage"; event: string; label: string; duration_s: number | null };
export type StepState = { step: Step; state: "done" | "active" | "pending" };

/** Pasos en orden según la plantilla: cada termograma se coloca antes o después de su etapa
 *  (la primera aparición si la etapa se repite); los que no tienen etapa van al final. */
export function buildSteps(tpl: Template | null | undefined): Step[] {
  if (!tpl) return [];
  const steps: Step[] = [];
  const placed = new Set<string>();
  const th = (stage: string, pos: "before" | "after") => {
    for (const m of tpl.thermal) {
      if (m.at?.stage === stage && m.at.pos === pos && !placed.has(m.name)) {
        placed.add(m.name);
        steps.push({ kind: "thermal", event: `THERMAL_${m.name}`, label: `Termograma ${m.name}` });
      }
    }
  };
  const seen = new Set<string>();
  const lastIdx = new Map<string, number>();
  tpl.stages.forEach((s, i) => lastIdx.set(s.event, i));
  tpl.stages.forEach((s, i) => {
    if (!seen.has(s.event)) th(s.event, "before");
    seen.add(s.event);
    steps.push({ kind: "stage", event: s.event, label: s.label || s.event, duration_s: s.duration_s });
    if (lastIdx.get(s.event) === i) th(s.event, "after");
  });
  for (const m of tpl.thermal) if (!placed.has(m.name)) steps.push({ kind: "thermal", event: `THERMAL_${m.name}`, label: `Termograma ${m.name}` });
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

/** Nombre de etapa válido para events.csv (lo mismo que valida el agente). */
export const toEvent = (s: string) => s.trim().toUpperCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 20);
export const toMoment = (s: string) => s.trim().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 12);
