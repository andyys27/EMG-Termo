import type { Session } from "../types";
import { Card, StatusBadge } from "../components/ui";

/** Cierre: todas las hipótesis en una tabla, con los datos que respaldan cada resultado. */
export default function Resumen({ s }: { s: Session }) {
  return (
    <section className="block chapter" id="resumen">
      <h2>En <em className="hl">resumen</em></h2>
      <p className="lead">Las hipótesis del protocolo y lo que mostraron los datos de {s.subject}.</p>
      <Card title="Hipótesis del protocolo">
        <div className="scroll-x"><table className="data">
          <thead><tr><th>Hipótesis</th><th>Resultado</th><th>Datos</th></tr></thead>
          <tbody>
            {s.hypotheses.map((h) => (
              <tr key={h.text}><td>{h.text}</td><td><StatusBadge result={h.result} /></td><td className="muted">{h.data}</td></tr>
            ))}
          </tbody>
        </table></div>
      </Card>
      <ul className="notice" aria-label="Avisos">
        {s.notice.map((n) => <li key={n}>{n}</li>)}
      </ul>
    </section>
  );
}
