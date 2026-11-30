/** Textos que dependen de los resultados: se arman con el veredicto y las cifras de cada sesión,
 *  para que la página sirva para cualquier participante y no solo para S01. */
import type { Session } from "./types";
import { fmt } from "./components/ui";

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

const vlBox = (s: Session) => s.phase_box.VL?.todas;
const stageMv = (s: Session, id: string, m = "VL") => s.stages.find((x) => x.id === id)?.muscles[m]?.rms_mv;
const lastDelta = (s: Session, roi: string) => s.thermal.moments.at(-1)?.roi[roi]?.delta;

export function answers(s: Session) {
  const b = vlBox(s);
  const vl = vlBox(s), bfMv = s.phase_mv.BF?.pico, vlMv = s.phase_mv.VL?.pico;
  const mdf = s.fatigue.VL?.map((f) => fmt(f.mean, 1)).join(" → ");
  const dVL = lastDelta(s, "VL"), dCtl = lastDelta(s, "control");
  const cooled = dVL !== undefined && dVL < 0;
  return {
    vl_pico: `${yn(verdict(s, "vl_pico"))}. En el pico llega al ${fmt(b?.pico.mean, 1)} % de su referencia, contra ${fmt(b?.inicio.mean, 1)} % al inicio y ${fmt(b?.recuperacion.mean, 1)} % en la recuperación.`,
    bf_menor: `${yn(verdict(s, "bf_menor"))}. En el pico, el bíceps femoral tiene ${fmt(bfMv, 3)} mV frente a ${fmt(vlMv, 3)} mV del vasto lateral.`,
    fatiga_vl: `${yn(verdict(s, "fatiga_vl"))}. La frecuencia mediana del vasto lateral fue ${mdf} Hz en las series.`,
    reposo_vl: `${yn(verdict(s, "reposo_vl"))}. En el enfriamiento el vasto lateral quedó en ${fmt(stageMv(s, "RECOVERY"), 3)} mV; en el reposo inicial tenía ${fmt(stageMv(s, "REST"), 3)} mV.`,
    piel_vl: `${yn(verdict(s, "piel_vl"))}. Al final, la piel sobre el vasto lateral cambió ${fmt(dVL, 2)} °C${dCtl !== undefined ? ` y el muslo de control ${fmt(dCtl, 2)} °C` : ""}${verdict(s, "piel_vl") === "no" && cooled ? ": se enfrió en lugar de calentarse" : ""}.`,
    hero: heroAnswer(s, vl !== undefined),
  };
}

function heroAnswer(s: Session, hasVL: boolean): string {
  if (!hasVL) return "No hay repeticiones válidas suficientes para describir la activación.";
  const parts: string[] = [];
  const v1 = verdict(s, "vl_pico");
  parts.push(v1 === "yes" ? "Sí para el vasto lateral: su activación sigue con claridad las fases de cada repetición."
    : v1 === "no" ? "No con claridad: el vasto lateral no alcanzó su máximo en el pico de la sentadilla." : "En parte para el vasto lateral.");
  const extra: string[] = [];
  const v2 = verdict(s, "bf_menor");
  if (v2 !== "na") extra.push(v2 === "no" ? "el bíceps femoral se activó tanto o más que el vasto lateral" : "el bíceps femoral se activa mucho menos");
  const v3 = verdict(s, "fatiga_vl");
  if (v3 !== "na") extra.push(v3 === "yes" ? "hubo signos de fatiga entre series" : "no se detectó fatiga");
  const v5 = verdict(s, "piel_vl");
  if (v5 !== "na") extra.push(v5 === "yes" ? "la piel sobre el músculo se calentó con el ejercicio" : "la temperatura de la piel no reflejó el ejercicio");
  if (extra.length) parts.push(extra.join(", ").replace(/^./, (c) => c.toUpperCase()).replace(/, ([^,]*)$/, " y $1") + ".");
  return parts.join(" ");
}

/** La vista anterior pone la pierna derecha del participante a la izquierda de la imagen. */
export function legs(s: Session) {
  const ev = s.participant?.evaluated_leg || "Derecha";
  const other = ev === "Derecha" ? "Izquierda" : "Derecha";
  return { evaluated: ev, control: other, injury: s.participant?.injury || "" };
}
