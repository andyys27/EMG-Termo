import { lazy, Suspense, useEffect, useState } from "react";
import type { Session } from "./types";
import Resumen from "./sections/Resumen";
import { Hero } from "./sections/Story";
// Las herramientas se cargan solo al abrirlas: la página de resultados no las necesita
const Captura = lazy(() => import("./capture/Captura"));
const Analizar = lazy(() => import("./thermo/Analizar"));
const Resultados = lazy(() => import("./Resultados"));
import { answers } from "./answers";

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

      {TOOLS.includes(page) ? (
        <main><Suspense fallback={<p className="muted">Cargando la herramienta…</p>}>{page === "captura" ? <Captura /> : <Analizar />}</Suspense></main>
      ) : (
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
                <Suspense fallback={<p className="muted">Cargando resultados…</p>}><Resultados d={d} /></Suspense>
              )}
            </main>
          )}
        </>
      )}
    </div>
  );
}
