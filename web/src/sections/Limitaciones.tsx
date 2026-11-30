import type { Session } from "../types";
import { Card, fmt } from "../components/ui";

export default function Limitaciones({ s }: { s: Session }) {
  const p = s.params;
  return (
    <section className="block chapter" id="limitaciones">
      <h2>Limitaciones y <em className="hl">método</em></h2>
      <p className="lead">Lo que hay que tener en cuenta al leer estos resultados.</p>
      <div className="grid2">
        {s.limitations.length > 0 ? (
          <Card title={`Limitaciones (${s.limitations.length})`} subtitle="Redactadas en el informe de esta sesión">
            {s.limitations.map((l, i) => (
              <details className="lim" key={l.title}>
                <summary>{i + 1}. {l.title}</summary>
                <p>{l.text}</p>
              </details>
            ))}
          </Card>
        ) : (
          <Card title="Observaciones automáticas" subtitle="Generadas a partir de los resultados; esta sesión aún no tiene limitaciones redactadas en un informe">
            <ul className="obs">{s.observations.map((o) => <li key={o}>{o}</li>)}</ul>
          </Card>
        )}
        <Card title="Participante y condiciones">
          <table className="data">
            <tbody>
              <tr><th>Participante</th><td>{s.subject}{s.participant.sex ? ` · ${s.participant.sex}` : ""}{s.participant.age ? ` · ${s.participant.age} años` : ""}</td></tr>
              {s.participant.evaluated_leg && <tr><th>Pierna evaluada</th><td>{s.participant.evaluated_leg}</td></tr>}
              {s.participant.injury && <tr><th>Lesiones</th><td>{s.participant.injury}</td></tr>}
              <tr><th>Sala</th><td>{s.conditions.room_temp_c != null ? `${fmt(s.conditions.room_temp_c, 1)} °C` : "temperatura no registrada"}{s.conditions.humidity_pct != null ? ` · ${fmt(s.conditions.humidity_pct, 0)} % HR` : ""}</td></tr>
              <tr><th>Cámara</th><td>{s.conditions.camera_distance_m != null ? `${fmt(s.conditions.camera_distance_m, 2)} m` : "—"}{s.conditions.emissivity != null ? ` · ε = ${fmt(s.conditions.emissivity, 2)}` : ""}{s.conditions.reflected_temp_c != null ? ` · T refl. ${fmt(s.conditions.reflected_temp_c, 1)} °C` : ""}</td></tr>
              {s.conditions.notes && <tr><th>Notas</th><td>{s.conditions.notes}</td></tr>}
            </tbody>
          </table>
        </Card>
        <Card title="Procesamiento">
          <table className="data">
            <tbody>
              <tr><th>Filtro</th><td>Butterworth 4.º orden, {String(p.band_hz).replace(",", "–")} Hz, fase cero</td></tr>
              <tr><th>RMS</th><td>Ventanas de {p.rms_window_ms} ms, {Number(p.rms_overlap) * 100} % de traslape</td></tr>
              <tr><th>Envolvente</th><td>Rectificación + pasa-bajas a {p.envelope_hz} Hz</td></tr>
              <tr><th>Segmentación</th><td>Picos de la envolvente de {s.muscles[0]} ({String(p.segmentation)})</td></tr>
              <tr><th>Fases</th><td>{p.phases}</td></tr>
              <tr><th>Exclusión</th><td>{p.exclusion}</td></tr>
              <tr><th>Latencia</th><td>{p.onset}</td></tr>
              {s.crosstalk?.mode && <tr><th>Fuga entre canales</th><td>Corrección {s.crosstalk.mode}, k mediana {fmt(s.crosstalk.k_median, 3)} (p95 {fmt(s.crosstalk.k_p95, 3)})</td></tr>}
              <tr><th>Normalización</th><td>{s.muscles.map((m) => `${m}: ${fmt(s.normalization[m].ref_mv, 3)} mV`).join(" · ")} ({({ mean_valid_peaks: "media de los picos de las repeticiones válidas", mvc: "CVM", max_rms: "RMS máximo" } as Record<string, string>)[s.normalization[s.muscles[0]]?.method] ?? s.normalization[s.muscles[0]]?.method})</td></tr>
            </tbody>
          </table>
        </Card>
      </div>
    </section>
  );
}
