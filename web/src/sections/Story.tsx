import type { ReactNode } from "react";
import type { Session } from "../types";
import { StatusBadge, fmt } from "../components/ui";
import { answers, names } from "../answers";

/** Portada: la pregunta del estudio, la respuesta corta y tres cifras clave. */
export function Hero({ s }: { s: Session }) {
  const n = names(s);
  const vl = s.phase_box[n.m1]?.todas;
  const bf = n.m2 ? s.phase_box[n.m2]?.todas : undefined;
  const lastVL = n.roi ? s.thermal.moments.at(-1)?.roi[n.roi]?.delta : undefined;
  const peakOf = (b?: typeof vl) => (b ? Object.entries(b).sort((x, y) => (y[1].mean ?? 0) - (x[1].mean ?? 0))[0]?.[0] : undefined);
  const facts = [
    vl && { value: `${fmt(vl.pico?.mean, 0)} %`, text: `activación del ${n.n1} en el pico de la repetición, frente a ${fmt(vl.inicio?.mean, 0)} % al inicio` },
    bf && { value: `${fmt(bf.pico?.mean, 0)} %`, text: `del ${n.n2} en el pico${peakOf(bf) === peakOf(vl) ? `: alcanza su máximo en la misma fase que el ${n.n1}` : ""}` },
    lastVL !== undefined && { value: `${lastVL > 0 ? "+" : ""}${fmt(lastVL, 2)} °C`, text: `cambio de temperatura sobre el ${n.n1} al final${lastVL < 0 ? ": la piel se enfrió en lugar de calentarse" : ""}` },
  ].filter(Boolean) as { value: string; text: string }[];
  return (
    <section className="hero" aria-labelledby="hero-title">
      <span className="chip"><span className="live" aria-hidden="true" />Sujeto {s.subject} · {s.date} · {s.reps.valid} repeticiones válidas</span>
      <h2 id="hero-title">¿Se puede ver <em className="hl">cuándo</em> y <em className="hl">cuánto</em> trabaja cada músculo en cada repetición de {n.exercise}?</h2>
      <p className="hero-answer">{answers(s).hero}</p>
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
