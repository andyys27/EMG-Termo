/** Textos que dependen de los resultados: se arman con el veredicto y las cifras de cada sesión,
 *  para que la página sirva para cualquier participante y no solo para S01. */
import type { Session } from "./types";
import { fmt, muscleNames } from "./components/ui";

/** Nombres que usan los textos: músculo principal y secundario, ejercicio y su ROI térmica. */
export function names(s: Session) {
  const N = muscleNames(s), [m1, m2] = s.muscles;
  const low = (x?: string) => (x ? x.charAt(0).toLowerCase() + x.slice(1) : "");
  return { m1, m2, n1: low(N[m1]), n2: low(N[m2]), N1: N[m1], N2: N[m2], exercise: s.study?.exercise ?? "el ejercicio",
    roi: s.thermal.rois.find((r) => r === m1) ?? s.thermal.rois[0] };
}

/** Repeticiones: las que se hicieron, las que detectó el EMG y las que entraron al análisis. */
export function repsText(s: Session, short = false): string {
  const { planned, total, valid } = s.reps;
  if (short) return planned ? `${planned} repeticiones` : `${total} repeticiones`;
  return planned && planned !== total
    ? `${planned} repeticiones (${total} detectadas en el EMG, ${valid} usadas en el análisis)`
    : `${total} repeticiones (${valid} usadas en el análisis)`;
}

/** Pregunta de cada hipótesis, con los nombres de la sesión. */
export function questions(s: Session): Record<string, string> {
  const n = names(s);
  return {
    vl_pico: `¿El ${n.n1} se activa más en el pico de cada repetición?`,
    bf_menor: `¿El ${n.n2} trabaja menos que el ${n.n1}?`,
    fatiga_vl: "¿Aparece fatiga de una serie a otra?",
    fatiga_bf: `¿Aparece fatiga en el ${n.n2}?`,
    reposo_vl: "¿La actividad vuelve al reposo al terminar?",
    reposo_bf: `¿El ${n.n2} vuelve al reposo al terminar?`,
    piel_vl: `¿La piel sobre el ${n.n1} se calienta?`,
  };
}

export type Verdict = "yes" | "no" | "partial" | "na";

export function verdict(s: Session, id: string): Verdict {
  const h = s.hypotheses.find((x) => x.id === id);
  if (!h) return "na";
  const r = h.result.toLowerCase();
  if (r.startsWith("no se cumple")) return "no";
  if (r.startsWith("se cumple")) return r.includes("no concluyente") ? "partial" : "yes";
  return "partial";
}
export const result = (s: Session, id: string) => s.hypotheses.find((x) => x.id === id)?.result ?? "sin datos";
const yn = (v: Verdict) => (v === "yes" ? "Sí" : v === "no" ? "No" : v === "partial" ? "En parte" : "Sin datos");

const vlBox = (s: Session) => s.phase_box[s.muscles[0]]?.todas;
const byRole = (s: Session, role: string, first = true) => {
  const st = s.stages.filter((x) => (x.role ?? ({ REST: "rest", RECOVERY: "recovery" } as Record<string, string>)[x.id]) === role);
  return first ? st[0] : st.at(-1);
};
const stageMv = (s: Session, role: string) => byRole(s, role, role === "rest")?.muscles[s.muscles[0]]?.rms_mv;
const lastDelta = (s: Session, roi: string) => s.thermal.moments.at(-1)?.roi[roi]?.delta;

export function answers(s: Session) {
  const b = vlBox(s);
  const n = names(s);
  const vl = vlBox(s), bfMv = n.m2 ? s.phase_mv[n.m2]?.pico : undefined, vlMv = s.phase_mv[n.m1]?.pico;
  const mdf = s.fatigue[n.m1]?.map((f) => fmt(f.mean, 1)).join(" → ");
  const mdf2 = n.m2 ? s.fatigue[n.m2]?.map((f) => fmt(f.mean, 1)).join(" → ") : undefined;
  const dVL = lastDelta(s, n.roi), ctl = s.thermal.rois.find((r) => /control/i.test(r)), dCtl = ctl ? lastDelta(s, ctl) : undefined;
  const cooled = dVL !== undefined && dVL < 0;
  return {
    vl_pico: `${yn(verdict(s, "vl_pico"))}. En el pico llega al ${fmt(b?.pico.mean, 1)} % de su referencia, contra ${fmt(b?.inicio.mean, 1)} % al inicio y ${fmt(b?.recuperacion.mean, 1)} % en la recuperación.`,
    bf_menor: `${yn(verdict(s, "bf_menor"))}. En el pico, el ${n.n2} tiene ${fmt(bfMv, 3)} mV frente a ${fmt(vlMv, 3)} mV del ${n.n1}.`,
    fatiga_vl: fatigueAnswer(s, mdf, mdf2),
    reposo_vl: `${yn(verdict(s, "reposo_vl"))}. Al final el ${n.n1} quedó en ${fmt(stageMv(s, "recovery"), 3)} mV; en el reposo inicial tenía ${fmt(stageMv(s, "rest"), 3)} mV.`,
    piel_vl: `${yn(verdict(s, "piel_vl"))}. Al final, la piel sobre el ${n.n1} cambió ${fmt(dVL, 2)} °C${dCtl !== undefined ? ` y la zona de control ${fmt(dCtl, 2)} °C` : ""}${verdict(s, "piel_vl") === "no" && cooled ? ": se enfrió en lugar de calentarse" : ""}.`,
    hero: heroAnswer(s, vl !== undefined),
  };
}

function fatigueAnswer(s: Session, mdf?: string, mdf2?: string): string {
  const n = names(s);
  const v1 = verdict(s, "fatiga_vl"), v2 = verdict(s, "fatiga_bf");
  const head = v2 === "na" ? yn(v1) : v1 === v2 ? yn(v1) : "En parte";
  let t = `${head}. La frecuencia mediana del ${n.n1} fue ${mdf} Hz en las series`;
  if (v2 !== "na" && mdf2) t += ` (${v1 === "yes" ? "baja" : "sin tendencia"}); la del ${n.n2}, ${mdf2} Hz (${v2 === "yes" ? "baja de serie a serie" : "sin tendencia"})`;
  return t + ".";
}

function heroAnswer(s: Session, hasVL: boolean): string {
  if (!hasVL) return "No hay repeticiones válidas suficientes para describir la activación.";
  const n = names(s);
  const parts: string[] = [];
  const v1 = verdict(s, "vl_pico");
  parts.push(v1 === "yes" ? `Sí para el ${n.n1}: su activación sigue con claridad las fases de cada repetición.`
    : v1 === "no" ? `No con claridad: el ${n.n1} no alcanzó su máximo en el pico de la repetición.` : `En parte para el ${n.n1}.`);
  const extra: string[] = [];
  const v2 = verdict(s, "bf_menor");
  if (v2 !== "na" && n.m2) extra.push(v2 === "no" ? `el ${n.n2} se activó tanto o más que el ${n.n1}` : `el ${n.n2} se activa menos que el ${n.n1}`);
  const v3 = verdict(s, "fatiga_vl"), v3b = verdict(s, "fatiga_bf");
  if (v3 !== "na" || v3b !== "na") extra.push(v3 === "yes" && v3b === "yes" ? "hubo signos de fatiga entre series"
    : v3 === "yes" ? `hubo signos de fatiga en el ${n.n1}` : v3b === "yes" ? `hubo signos de fatiga solo en el ${n.n2}` : "no se detectó fatiga");
  const v5 = verdict(s, "piel_vl");
  if (v5 !== "na") extra.push(v5 === "yes" ? "la piel sobre el músculo se calentó con el ejercicio" : "la piel sobre el músculo no se calentó");
  if (extra.length) parts.push(extra.join(", ").replace(/^./, (c) => c.toUpperCase()).replace(/, ([^,]*)$/, " y $1") + ".");
  return parts.join(" ");
}

/** La vista anterior pone la pierna derecha del participante a la izquierda de la imagen. */
export function legs(s: Session) {
  const ev = s.participant?.evaluated_leg || "Derecha";
  const other = ev === "Derecha" ? "Izquierda" : "Derecha";
  return { evaluated: ev, control: other, injury: s.participant?.injury || "" };
}
