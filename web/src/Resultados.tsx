import { useEffect, useState, type ReactNode } from "react";
import type { Session } from "./types";
import Linea from "./sections/Linea";
import Etapas from "./sections/Etapas";
import Fases from "./sections/Fases";
import Fatiga from "./sections/Fatiga";
import Termografia from "./sections/Termografia";
import Limitaciones from "./sections/Limitaciones";
import { Question } from "./sections/Story";
import { answers, questions, repsText, result } from "./answers";

const SECTIONS = [{ id: "musculo", label: "Actividad muscular" }, { id: "temperatura", label: "Temperatura" }, { id: "metodo", label: "Método y límites" }];

/** Índice de la página de resultados: sigue al desplazamiento y lleva a cada sección. */
function SectionNav() {
  const [cur, setCur] = useState(SECTIONS[0].id);
  useEffect(() => {
    const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) setCur(e.target.id); }, { rootMargin: "-30% 0px -60% 0px" });
    SECTIONS.forEach((x) => { const el = document.getElementById(x.id); if (el) io.observe(el); });
    return () => io.disconnect();
  }, []);
  return (
    <nav className="section-nav" aria-label="Secciones de resultados">
      {SECTIONS.map((x) => (
        <button key={x.id} aria-current={cur === x.id ? "true" : undefined}
          onClick={() => document.getElementById(x.id)?.scrollIntoView({ behavior: "smooth", block: "start" })}>{x.label}</button>
      ))}
    </nav>
  );
}

function PageIntro({ eyebrow, title, lead }: { eyebrow: string; title: ReactNode; lead: string }) {
  return (
    <div className="page-intro">
      <p className="label">{eyebrow}</p>
      <h2>{title}</h2>
      <p className="lead">{lead}</p>
    </div>
  );
}

/** Página de resultados de la sesión publicada (se carga aparte: es la que usa las gráficas). */
export default function Resultados({ d }: { d: Session }) {
  const ans = answers(d);
  const Q = questions(d);
  const emgIds = ["vl_pico", "bf_menor", "fatiga_vl", "reposo_vl"].filter((id) => d.hypotheses.some((h) => h.id === id));
  const q = (id: string, k: number) => (
    <Question key={id} n={k} q={Q[id] ?? d.hypotheses.find((h) => h.id === id)?.text} result={id === "fatiga_vl" && d.hypotheses.some((h) => h.id === "fatiga_bf") && result(d, "fatiga_bf") !== result(d, id) ? `en parte: ${result(d, id)} en VL, ${result(d, "fatiga_bf")} en BF` : result(d, id)} answer={(ans as Record<string, string>)[id] ?? d.hypotheses.find((h) => h.id === id)?.data} />
  );
  return (
                <>
      <PageIntro eyebrow={`Sesión ${d.subject} · ${d.date}`} title={<>Resultados de la <em className="hl">sesión</em></>}
        lead={`${d.study?.exercise ? `${d.study.exercise.charAt(0).toUpperCase()}${d.study.exercise.slice(1)}: ` : ""}EMG de ${d.muscles.length} músculo${d.muscles.length > 1 ? "s" : ""} durante ${repsText(d, true)}${d.thermal.moments.length ? ` y ${d.thermal.moments.length} termogramas` : ""}.`} />
      <SectionNav />
      <div id="musculo" className="anchor">
        <Linea s={d} />
        {emgIds[0] && q(emgIds[0], 1)}
        {emgIds[1] && q(emgIds[1], 2)}
        <Fases s={d} />
        {emgIds[2] && q(emgIds[2], 3)}
        <Fatiga s={d} />
        {emgIds[3] && q(emgIds[3], 4)}
        <Etapas s={d} />
      </div>
      <div id="temperatura" className="anchor">
        {d.thermal.moments.length > 0 ? (
          <>
            {d.hypotheses.some((h) => h.id === "piel_vl") && q("piel_vl", emgIds.length + 1)}
            <Termografia s={d} />
          </>
        ) : <p className="muted">Esta sesión no tiene termogramas.</p>}
      </div>
      <div id="metodo" className="anchor"><Limitaciones s={d} /></div>
    </>
  );
}
