import { useEffect, useState, type ReactNode } from "react";
import type { Session } from "./types";
import Resumen from "./sections/Resumen";
import Linea from "./sections/Linea";
import Etapas from "./sections/Etapas";
import Fases from "./sections/Fases";
import Fatiga from "./sections/Fatiga";
import Termografia from "./sections/Termografia";
import Limitaciones from "./sections/Limitaciones";
import { Hero, Question } from "./sections/Story";
import Captura from "./capture/Captura";
import { fmt } from "./components/ui";

const PAGES = [
  { id: "inicio", label: "Inicio" },
  { id: "emg", label: "Actividad muscular" },
  { id: "termografia", label: "Temperatura" },
  { id: "metodo", label: "Método y límites" },
  { id: "captura", label: "Captura" },
] as const;
type PageId = (typeof PAGES)[number]["id"];

const readHash = (): PageId => {
  const id = location.hash.replace(/^#\/?/, "") as PageId;
  return PAGES.some((p) => p.id === id) ? id : "inicio";
};

function PageNav({ page }: { page: PageId }) {
  const i = PAGES.findIndex((p) => p.id === page);
  const prev = PAGES[i - 1], next = PAGES[i + 1];
  return (
    <nav className="page-nav" aria-label="Páginas anterior y siguiente">
      {prev ? <a href={`#/${prev.id}`} className="pn prev"><span className="label">Anterior</span>{prev.label}</a> : <span />}
      {next && next.id !== "captura" ? <a href={`#/${next.id}`} className="pn next"><span className="label">Siguiente</span>{next.label}</a> : <span />}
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

export default function App() {
  const [page, setPage] = useState<PageId>(readHash);
  const [index, setIndex] = useState<{ subject: string; date: string; file: string }[]>([]);
  const [subject, setSubject] = useState<string>("");
  const [data, setData] = useState<Session | null>(null);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    const on = () => { setPage(readHash()); window.scrollTo({ top: 0 }); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);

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

  useEffect(() => {
    const p = PAGES.find((x) => x.id === page);
    document.title = `${p?.label ?? ""} · EMG-Termo`;
  }, [page]);

  const d = data;
  const stage = (id: string) => d?.stages.find((x) => x.id === id)?.muscles.VL.rms_mv;
  return (
    <div className="app">
      <header className="top">
        <a href="#/inicio" className="brand">EMG-Termo</a>
        <nav className="tabs" aria-label="Páginas">
          {PAGES.map((p) => (
            <a key={p.id} href={`#/${p.id}`} aria-current={page === p.id ? "page" : undefined}
              className={p.id === "captura" ? "tab-capture" : undefined}>{p.label}</a>
          ))}
        </nav>
        {index.length > 1 && page !== "captura" && (
          <select className="btn" value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Sesión">
            {index.map((x) => <option key={x.subject} value={x.subject}>{x.subject} · {x.date}</option>)}
          </select>
        )}
      </header>

      {page === "captura" ? <main><Captura /></main> : (
        <>
          {error && <p role="alert">{error}</p>}
          {!d && !error && <p className="muted">Cargando…</p>}
          {d && (
            <main key={page}>
              {page === "inicio" && (
                <>
                  <Hero s={d} />
                  <Resumen s={d} />
                  <div className="cards-3">
                    <a className="nav-card" href="#/emg"><span className="label">01–04</span><strong>Actividad muscular</strong><span className="muted">Fases de la sentadilla, co-contracción, fatiga y recuperación.</span></a>
                    <a className="nav-card" href="#/termografia"><span className="label">05</span><strong>Temperatura</strong><span className="muted">Siete termogramas y su relación con la activación.</span></a>
                    <a className="nav-card" href="#/metodo"><span className="label">Método</span><strong>Método y límites</strong><span className="muted">Cómo se procesó y qué hay que tener en cuenta.</span></a>
                  </div>
                </>
              )}
              {page === "emg" && (
                <>
                  <PageIntro eyebrow="Preguntas 01–04" title={<>Actividad <em className="hl">muscular</em></>}
                    lead={`Electromiografía del vasto lateral y del bíceps femoral durante ${d.reps.total} repeticiones (${d.reps.valid} válidas).`} />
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
                </>
              )}
              {page === "termografia" && (
                <>
                  <PageIntro eyebrow="Pregunta 05" title={<><em className="hl">Temperatura</em> de la piel</>}
                    lead="Termografía infrarroja de la vista anterior de los muslos antes y después de cada etapa." />
                  <Question n={5} q={<>¿La piel sobre el vasto lateral se <em className="hl">calienta</em>?</>} result={d.hypotheses[6].result}
                    answer={<>No. Se enfrió {fmt(Math.abs(d.thermal.moments.at(-1)!.roi.VL.delta), 2)} °C, casi igual que el muslo de control: un cambio general, no local.</>} />
                  <Termografia s={d} />
                </>
              )}
              {page === "metodo" && <Limitaciones s={d} />}
              <PageNav page={page} />
              <footer>
                Datos agregados y codificados del sujeto {d.subject}; no se publican señales crudas ni imágenes térmicas.
                Generado el {d.generated?.slice(0, 16).replace("T", " ")} con el commit {d.commit} · protocolo {d.protocol_version}.
              </footer>
            </main>
          )}
        </>
      )}
    </div>
  );
}
