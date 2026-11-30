import { useEffect, useState } from "react";
import { api, type Meta } from "./agent";

const EMPTY: Meta = {
  participant: { sex: null, age: null, evaluated_leg: null, injury: null, notes: null },
  conditions: { room_temp_c: null, humidity_pct: null, camera_distance_m: 1.43, emissivity: 0.98, reflected_temp_c: null, notes: null },
};
type Field = { group: keyof Meta; key: string; label: string; type: "text" | "number" | "select"; options?: string[]; step?: number; unit?: string; wide?: boolean };
const FIELDS: Field[] = [
  { group: "participant", key: "sex", label: "Sexo", type: "select", options: ["", "Mujer", "Hombre", "Otro"] },
  { group: "participant", key: "age", label: "Edad", type: "number", step: 1, unit: "años" },
  { group: "participant", key: "evaluated_leg", label: "Pierna evaluada", type: "select", options: ["", "Derecha", "Izquierda"] },
  { group: "participant", key: "injury", label: "Lesiones o condiciones", type: "text", wide: true },
  { group: "conditions", key: "room_temp_c", label: "Temperatura de la sala", type: "number", step: 0.1, unit: "°C" },
  { group: "conditions", key: "humidity_pct", label: "Humedad", type: "number", step: 1, unit: "%" },
  { group: "conditions", key: "camera_distance_m", label: "Distancia de la cámara", type: "number", step: 0.01, unit: "m" },
  { group: "conditions", key: "emissivity", label: "Emisividad", type: "number", step: 0.01 },
  { group: "conditions", key: "reflected_temp_c", label: "Temperatura reflejada", type: "number", step: 0.1, unit: "°C" },
  { group: "conditions", key: "notes", label: "Notas de la sesión", type: "text", wide: true },
];

/** Datos codificados del participante y condiciones de la sala/cámara, guardados en session.json.
 *  Nunca el nombre: el participante se identifica solo por su código. */
export default function MetaForm({ session, act, initial }: { session: string; act: (fn: () => Promise<unknown>) => void; initial?: Partial<Meta["participant"]> }) {
  const [m, setM] = useState<Meta>(EMPTY);
  const [saved, setSaved] = useState(false);
  useEffect(() => {
    api.meta(session).then((x) => setM({
      participant: { ...EMPTY.participant, ...Object.fromEntries(Object.entries(x.participant).filter(([, v]) => v != null)), ...(initial ?? {}) } as Meta["participant"],
      conditions: { ...EMPTY.conditions, ...Object.fromEntries(Object.entries(x.conditions).filter(([, v]) => v != null)) } as Meta["conditions"],
    })).catch(() => setM(EMPTY));
    setSaved(false);
  }, [session]); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (f: Field, raw: string) => {
    const v = raw === "" ? null : f.type === "number" ? Number(raw) : raw;
    setM({ ...m, [f.group]: { ...m[f.group], [f.key]: v } });
    setSaved(false);
  };
  const val = (f: Field) => {
    const v = (m[f.group] as Record<string, unknown>)[f.key];
    return v == null ? "" : String(v);
  };
  return (
    <div className="card">
      <h3>Participante y condiciones</h3>
      <p className="subtitle">Se guardan en session.json de {session}. Solo datos codificados: no escribas el nombre del participante.</p>
      {(["participant", "conditions"] as const).map((g) => (
        <fieldset key={g} className="meta-group">
          <legend className="label">{g === "participant" ? "Participante" : "Sala y cámara"}</legend>
          <div className="meta-grid">
            {FIELDS.filter((f) => f.group === g).map((f) => (
              <label key={f.key} className={f.wide ? "wide" : ""}>
                {f.label}{f.unit ? ` (${f.unit})` : ""}
                {f.type === "select" ? (
                  <select value={val(f)} onChange={(e) => set(f, e.target.value)}>
                    {f.options!.map((o) => <option key={o} value={o}>{o || "—"}</option>)}
                  </select>
                ) : (
                  <input type={f.type} step={f.step} value={val(f)} maxLength={f.type === "text" ? 200 : undefined}
                    onChange={(e) => set(f, e.target.value)} />
                )}
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      <button className="btn primary" onClick={() => act(async () => { setM(await api.saveMeta(session, m)); setSaved(true); })}>Guardar datos</button>
      {saved && <span className="small muted" style={{ marginLeft: 12 }}>Guardado ✓</span>}
    </div>
  );
}
