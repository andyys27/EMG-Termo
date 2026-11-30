import { useEffect, useState } from "react";
import type { Session } from "./types";
import Resumen from "./sections/Resumen";
import Linea from "./sections/Linea";
import Etapas from "./sections/Etapas";
import Fases from "./sections/Fases";
import Fatiga from "./sections/Fatiga";
import Termografia from "./sections/Termografia";
import Limitaciones from "./sections/Limitaciones";
import { Hero, Question } from "./sections/Story";
import { fmt } from "./components/ui";

export default function App() {
  const [index, setIndex] = useState<{ subject: string; date: string; file: string }[]>([]);
  const [subject, setSubject] = useState<string>("");
  const [data, setData] = useState<Session | null>(null);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    fetch("/data/index.json").then((r) => r.json()).then((idx) => {
      setIndex(idx);
      setSubject(idx[0]?.subject ?? "");
    }).catch(() => setError("No se pudo cargar el índice de sesiones."));
  }, []);

  useEffect(() => {
    const item = index.find((x) => x.subject === subject);
    if (!item) return;
    fetch(`/data/${item.file}`).then((r) => r.json()).then(setData)
      .catch(() => setError(`No se pudo cargar ${item.file}.`));
  }, [index, subject]);

  const d = data;
  const stage = (id: string) => d?.stages.find((x) => x.id === id)?.muscles.VL.rms_mv;
  return (
    <div className="app">
      <header className="top">
        <span className="brand">EMG-Termo</span>
        <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {index.length > 1 && (
            <select className="btn" value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Sesión">
              {index.map((x) => <option key={x.subject} value={x.subject}>{x.subject} · {x.date}</option>)}
            </select>
          )}
          <span className="label">BI2005 · Equipo 4</span>
        </span>
      </header>
      {error && <p role="alert">{error}</p>}
      {!d && !error && <p className="muted">Cargando…</p>}
      {d && (
        <main>
          <Hero s={d} />
          <Linea s={d} />
          <Question n={1} q={<>¿El vasto lateral se activa más en el <em className="hl">pico</em> de la sentadilla?</>} result={d.hypotheses[0].result}
            answer={<>Sí. En el pico llega al {fmt(d.phase_box.VL.todas.pico.mean, 1)} % de su referencia, contra {fmt(d.phase_box.VL.todas.inicio.mean, 1)} % al inicio y {fmt(d.phase_box.VL.todas.recuperacion.mean, 1)} % en la recuperación.</>} />
          <Question n={2} q={<>¿El bíceps femoral trabaja <em className="hl">menos</em>, como estabilizador?</>} result={d.hypotheses[1].result}
            answer={<>Sí en amplitud: {fmt(d.phase_mv.BF.pico, 3)} mV en el pico frente a {fmt(d.phase_mv.VL.pico, 3)} mV del vasto lateral, con su máximo en la misma fase.</>} />
          <Fases s={d} />
          <Question n={3} q={<>¿Aparece <em className="hl">fatiga</em> de una serie a otra?</>} result={d.hypotheses[3].result}
            answer={<>No. La frecuencia mediana del vasto lateral fue {d.fatigue.VL.map((f) => fmt(f.mean, 1)).join(" → ")} Hz: prácticamente igual en las tres series.</>} />
          <Fatiga s={d} />
          <Question n={4} q={<>¿La actividad <em className="hl">vuelve</em> al reposo al terminar?</>} result={d.hypotheses[4].result}
            answer={<>Sí. En el enfriamiento el vasto lateral bajó a {fmt(stage("RECOVERY"), 3)} mV, cerca de los {fmt(stage("REST"), 3)} mV del reposo.</>} />
          <Etapas s={d} />
          <Question n={5} q={<>¿La piel sobre el vasto lateral se <em className="hl">calienta</em>?</>} result={d.hypotheses[6].result}
            answer={<>No. Se enfrió {fmt(Math.abs(d.thermal.moments.at(-1)!.roi.VL.delta), 2)} °C, casi igual que el muslo de control: un cambio general, no local.</>} />
          <Termografia s={d} />
          <Resumen s={d} />
          <Limitaciones s={d} />
          <footer>
            Datos agregados y codificados del sujeto {d.subject}; no se publican señales crudas ni imágenes térmicas.
            Generado el {d.generated?.slice(0, 16).replace("T", " ")} con el commit {d.commit} · protocolo {d.protocol_version}.
          </footer>
        </main>
      )}
    </div>
  );
}
