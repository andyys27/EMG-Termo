import { useState } from "react";
import TermoTool from "./TermoTool";
import EmgTool from "../emg/EmgTool";
import Combinado from "./Combinado";

type Mode = "termo" | "emg" | "ambos";
const MODES: { id: Mode; title: string; text: string; ready: boolean }[] = [
  { id: "termo", title: "Solo termografía", text: "CSV, JPG radiométrico o imagen con paleta: ROI, alineación, histogramas, perfiles y mapas de ΔT.", ready: true },
  { id: "emg", title: "Solo EMG", text: "CSV de cualquier equipo y número de canales: filtrado, RMS, repeticiones, fatiga, co-contracción y espectro.", ready: true },
  { id: "ambos", title: "EMG + termografía", text: "Ambas en una línea de tiempo común: actividad entre termogramas, ΔT y su relación.", ready: true },
];

/** Análisis independiente del proyecto: el usuario trae sus archivos y no necesita seguir ningún protocolo. */
export default function Analizar() {
  const [mode, setMode] = useState<Mode>("termo");
  return (
    <div>
      <div className="page-intro">
        <p className="label">Herramientas</p>
        <h2>Analiza <em className="hl">tus</em> datos</h2>
        <p className="lead">Sin protocolo fijo ni instalación: elige qué datos tienes, súbelos y obtén los resultados. Todo se calcula en este navegador; los archivos no se envían a ningún servidor.</p>
      </div>
      <div className="cards-3" role="radiogroup" aria-label="Tipo de datos">
        {MODES.map((m) => (
          <button key={m.id} role="radio" aria-checked={mode === m.id} disabled={!m.ready} className={`nav-card mode-card ${mode === m.id ? "on" : ""}`} onClick={() => setMode(m.id)}>
            <span className="label">{m.ready ? "Disponible" : "Próximamente"}</span><strong>{m.title}</strong><span className="muted">{m.text}</span>
          </button>
        ))}
      </div>
      <div className="tool-body">{mode === "termo" && <TermoTool />}{mode === "emg" && <EmgTool />}{mode === "ambos" && <Combinado />}</div>
    </div>
  );
}
