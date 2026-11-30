import type { Session } from "../types";
import { Card, fmt } from "../components/ui";

export default function Limitaciones({ s }: { s: Session }) {
  const p = s.params;
  return (
    <section className="block chapter" id="limitaciones">
      <h2>Limitaciones y <em className="hl">método</em></h2>
      <p className="lead">Lo que hay que tener en cuenta al leer estos resultados.</p>
      <div className="grid2">
        <Card title={`Limitaciones (${s.limitations.length})`}>
          {s.limitations.map((l, i) => (
            <details className="lim" key={l.title}>
              <summary>{i + 1}. {l.title}</summary>
              <p>{l.text}</p>
            </details>
          ))}
        </Card>
        <Card title="Procesamiento">
          <table className="data">
            <tbody>
              <tr><th>Filtro</th><td>Butterworth 4.º orden, {String(p.band_hz).replace(",", "–")} Hz, fase cero</td></tr>
              <tr><th>RMS</th><td>Ventanas de {p.rms_window_ms} ms, {Number(p.rms_overlap) * 100} % de traslape</td></tr>
              <tr><th>Envolvente</th><td>Rectificación + pasa-bajas a {p.envelope_hz} Hz</td></tr>
              <tr><th>Segmentación</th><td>Picos de la envolvente del VL ({String(p.segmentation)})</td></tr>
              <tr><th>Fases</th><td>{p.phases}</td></tr>
              <tr><th>Exclusión</th><td>{p.exclusion}</td></tr>
              <tr><th>Latencia</th><td>{p.onset}</td></tr>
              <tr><th>Fuga ch1→ch2</th><td>Corrección {s.crosstalk.mode}, k mediana {fmt(s.crosstalk.k_median, 3)} (p95 {fmt(s.crosstalk.k_p95, 3)})</td></tr>
              <tr><th>Normalización</th><td>{s.muscles.map((m) => `${m}: ${fmt(s.normalization[m].ref_mv, 3)} mV`).join(" · ")} (media de picos)</td></tr>
            </tbody>
          </table>
        </Card>
      </div>
    </section>
  );
}
