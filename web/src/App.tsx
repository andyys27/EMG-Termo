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
import Analizar from "./thermo/Analizar";
import { answers, questions, result } from "./answers";

const PAGES = [
  { id: "inicio", label: "Inicio" },
  { id: "resultados", label: "Resultados" },
  { id: "analizar", label: "Analizar" },
  { id: "captura", label: "Captura" },
] as const;
type PageId = (typeof PAGES)[number]["id"];
/** Páginas que no dependen de la sesión publicada. */
const TOOLS: PageId[] = ["analizar", "captura"];
/** Enlaces anteriores (#/emg, #/termografia, #/metodo) llevan a su sección dentro de Resultados. */
const OLD: Record<string, string> = { emg: "musculo", termografia: "temperatura", metodo: "metodo" };

const readHash = (): { page: PageId; section?: string } => {
  const id = location.hash.replace(/^#\/?/, "");
  if (OLD[id]) return { page: "resultados", section: OLD[id] };
  return { page: PAGES.some((p) => p.id === id) ? (id as PageId) : "inicio" };
};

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

export default function App() {
  const [{ page, section }, setRoute] = useState(readHash);
  const [index, setIndex] = useState<{ subject: string; date: string; file: string }[]>([]);
  const [subject, setSubject] = useState<string>("");
  const [data, setData] = useState<Session | null>(null);
  const [error, setError] = useState<string>("");

  useEffect(() => {
    const on = () => { const r = readHash(); setRoute(r); if (!r.section) window.scrollTo({ top: 0 }); };
    window.addEventListener("hashchange", on);
    return () => window.removeEventListener("hashchange", on);
  }, []);
  useEffect(() => { // Enlace antiguo a una sección: ir a ella cuando ya esté dibujada
    if (!section || !data) return;
    const t = setTimeout(() => document.getElementById(section)?.scrollIntoView({ block: "start" }), 50);
    return () => clearTimeout(t);
  }, [section, data]);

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
  const ans = d ? answers(d) : null;
  const Q = d ? questions(d) : {};
  const emgIds = ["vl_pico", "bf_menor", "fatiga_vl", "reposo_vl"].filter((id) => d?.hypotheses.some((h) => h.id === id));
  const q = (id: string, k: number) => d && ans && (
    <Question key={id} n={k} q={Q[id] ?? d.hypotheses.find((h) => h.id === id)?.text} result={result(d, id)} answer={(ans as Record<string, string>)[id] ?? d.hypotheses.find((h) => h.id === id)?.data} />
  );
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
        {index.length > 1 && !TOOLS.includes(page) && (
          <select className="btn" value={subject} onChange={(e) => setSubject(e.target.value)} aria-label="Sesión">
            {index.map((x) => <option key={x.subject} value={x.subject}>{x.subject} · {x.date}</option>)}
          </select>
        )}
      </header>

      {page === "captura" ? <main><Captura /></main> : page === "analizar" ? <main><Analizar /></main> : (
        <>
          {error && <p role="alert">{error}</p>}
          {!d && !error && <p className="muted">Cargando…</p>}
          {d && ans && (
            <main key={page}>
              {page === "inicio" && (
                <>
                  <section className="platform">
                    <p className="label">Plataforma</p>
                    <h2>Electromiografía y termografía, <em className="hl">del registro al análisis</em></h2>
                    <p className="lead">Registra EMG con el nodo inalámbrico, suma termogramas de la misma sesión y analiza ambos sin seguir un protocolo fijo. También funciona con archivos de otros equipos y cámaras.</p>
                    <div className="cards-3 tight">
                      <a className="nav-card" href="#/analizar"><span className="label">Sin instalar nada</span><strong>Analizar</strong><span className="muted">Sube EMG de cualquier equipo, termogramas de cualquier cámara o ambos y obtén métricas, gráficas y CSV.</span></a>
                      <a className="nav-card" href="#/captura"><span className="label">Con el agente local</span><strong>Captura</strong><span className="muted">Conecta el circuito, mira la señal en vivo, graba siguiendo una plantilla de protocolo o en modo libre.</span></a>
                      <a className="nav-card" href="#/resultados"><span className="label">Sesión {d.subject}</span><strong>Resultados</strong><span className="muted">El análisis completo de la sesión publicada: activación por fase, fatiga, temperatura y método.</span></a>
                    </div>
                  </section>
                  <Hero s={d} />
                  <Resumen s={d} />
                  <p style={{ marginTop: 24 }}><a className="btn primary" href="#/resultados">Ver todos los resultados</a></p>
                </>
              )}
              {page === "resultados" && (
                <>
                  <PageIntro eyebrow={`Sesión ${d.subject} · ${d.date}`} title={<>Resultados de la <em className="hl">sesión</em></>}
                    lead={`${d.study?.exercise ? `${d.study.exercise.charAt(0).toUpperCase()}${d.study.exercise.slice(1)}: ` : ""}EMG de ${d.muscles.length} músculo${d.muscles.length > 1 ? "s" : ""} durante ${d.reps.total} repeticiones (${d.reps.valid} válidas)${d.thermal.moments.length ? ` y ${d.thermal.moments.length} termogramas` : ""}.`} />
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
              )}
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
