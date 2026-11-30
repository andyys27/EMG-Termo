import type { ReactNode } from "react";
import type { Session } from "../types";
import { StatusBadge, fmt } from "../components/ui";

/** Portada: la pregunta del estudio, la respuesta corta y tres cifras clave. */
export function Hero({ s }: { s: Session }) {
  const vl = s.phase_box.VL.todas;
  const bf = s.phase_box.BF.todas;
  const lastVL = s.thermal.moments.at(-1)?.roi.VL.delta;
  const facts = [
    { value: `${fmt(vl.pico.mean, 0)} %`, text: `activación del vasto lateral en el pico de la sentadilla, frente a ${fmt(vl.inicio.mean, 0)} % al inicio` },
    { value: `${fmt(bf.pico.mean, 0)} %`, text: "del bíceps femoral en el pico: alcanza su máximo en la misma fase que el vasto lateral" },
    { value: `${fmt(lastVL, 2)} °C`, text: "cambio de temperatura sobre el vasto lateral al final: la piel se enfrió en lugar de calentarse" },
  ];
  return (
    <section className="hero" aria-labelledby="hero-title">
      <span className="chip"><span className="live" aria-hidden="true" />Sujeto {s.subject} · {s.date} · {s.reps.valid} repeticiones válidas</span>
      <h2 id="hero-title">¿Se puede ver <em className="hl">cuándo</em> y <em className="hl">cuánto</em> trabaja cada músculo en una sentadilla?</h2>
      <p className="hero-answer">
        Sí para el vasto lateral: su activación sigue con claridad las fases de cada repetición. El bíceps femoral se
        activa mucho menos, no se detectó fatiga y la temperatura de la piel no reflejó el ejercicio.
      </p>
      <div className="facts">
        {facts.map((f) => (
          <div className="fact" key={f.text}><div className="fact-value">{f.value}</div><div className="fact-text">{f.text}</div></div>
        ))}
      </div>
    </section>
  );
}

/** Una pregunta por hipótesis, con la respuesta antes de la evidencia. */
export function Question({ n, q, result, answer }: { n: number; q: ReactNode; result: string; answer: ReactNode }) {
  return (
    <div className="question">
      <div className="q-num">Pregunta {String(n).padStart(2, "0")}</div>
      <h3 className="q-text">{q}</h3>
      <div className="q-answer"><StatusBadge result={result} /><span>{answer}</span></div>
    </div>
  );
}
