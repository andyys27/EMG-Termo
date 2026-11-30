import { useState } from "react";
import { Card } from "../components/ui";
import { matrixToCsv, type Shape } from "./core";
import { colorToMatrix, fitCalib, loadCalib, rawToMatrix, saveCalib, SOURCE_LABEL, type ColorCalib } from "./sources";
import ThermalCanvas, { ColorBar, RgbCanvas } from "./ThermalCanvas";
import { download, stem, type Img } from "./types";

const ACCEPT = ".csv,.txt,.jpg,.jpeg,.png,.bmp,.webp";

export function Dropzone({ onFiles, errors }: { onFiles: (f: File[]) => void; errors: string[] }) {
  return (
    <Card title="1 · Sube los termogramas" subtitle="Funciona con tres tipos de archivo, de cualquier cámara. Todo se procesa en este navegador; nada se sube a un servidor.">
      <label className="dropzone">
        <input type="file" multiple accept={ACCEPT} onChange={(e) => onFiles([...(e.target.files ?? [])])} />
        <strong>Elegir archivos</strong><span className="muted small">Puedes mezclar tipos; los de igual nombre se juntan (p. ej. IR_0347.csv + IR_0347.jpg)</span>
      </label>
      <ul className="source-list small">
        <li><strong>CSV con la matriz de temperaturas</strong>: lo exporta el software de la cámara. Es lo más exacto.</li>
        <li><strong>JPG radiométrico</strong> (Fotric TK6/H6): la imagen trae la matriz; no hace falta exportar el CSV. Error típico ±0.03 °C frente al CSV.</li>
        <li><strong>Cualquier imagen con paleta</strong> (PNG/JPG de otra cámara): se leen los colores contra la barra de la imagen. Aproximado; requiere indicar las temperaturas de los extremos de la barra.</li>
      </ul>
      {errors.map((e) => <p key={e} className="error-text">{e}</p>)}
    </Card>
  );
}

/** Calibración por color de una imagen pendiente: rectángulo sobre la barra y temperaturas de sus extremos. */
function ColorCalibCard({ im, onApply, onApplyAll, others }: { im: Img; onApply: (c: ColorCalib) => void; onApplyAll: (c: ColorCalib) => void; others: number }) {
  const [c, setC] = useState<ColorCalib>(im.color!.calib);
  const [err, setErr] = useState("");
  const vertical = c.h >= c.w;
  let preview = "";
  try { if (c.tStart !== null && c.tEnd !== null) preview = `${(colorToMatrix(im.color!.img, c).unmatched * 100).toFixed(0)} % de píxeles sin color reconocible`; } catch { /* aún no */ }
  const num = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")));
  return (
    <div className="calib">
      <div>
        <RgbCanvas img={im.color!.img} bar={c} onBar={(b) => setC({ ...c, ...b })} label={`Imagen ${im.file}: marca la barra de colores`} />
        <p className="small muted">Arrastra un rectángulo sobre la barra de colores, sin los números.</p>
      </div>
      <div>
        <h4>{im.file}</h4>
        <p className="small muted">Barra {vertical ? "vertical" : "horizontal"} de {Math.max(c.w, c.h)} px. Escribe la temperatura que indica la imagen en cada extremo.</p>
        <div className="roi-form">
          <label>{vertical ? "Arriba" : "Izquierda"} (°C)<input inputMode="decimal" value={c.tStart ?? ""} onChange={(e) => setC({ ...c, tStart: num(e.target.value) })} /></label>
          <label>{vertical ? "Abajo" : "Derecha"} (°C)<input inputMode="decimal" value={c.tEnd ?? ""} onChange={(e) => setC({ ...c, tEnd: num(e.target.value) })} /></label>
        </div>
        {preview && <p className="small muted">{preview}</p>}
        {err && <p className="error-text">{err}</p>}
        <div className="btn-row">
          <button className="btn primary" disabled={c.tStart === null || c.tEnd === null} onClick={() => { try { colorToMatrix(im.color!.img, c); onApply(c); } catch (e) { setErr((e as Error).message); } }}>Aplicar</button>
          {others > 0 && <button className="btn" disabled={c.tStart === null || c.tEnd === null} onClick={() => onApplyAll(c)}>Aplicar a las {others + 1} pendientes</button>}
        </div>
        {others > 0 && <p className="small muted">Usa la misma barra y temperaturas en las demás; sirve si la cámara tenía la escala fija.</p>}
      </div>
    </div>
  );
}

export default function Imagenes({ imgs, setImgs, refId, setRefId, range, shapes, colors, align, setAlign, aligning, onFiles, errors, realign }: {
  imgs: Img[]; setImgs: (f: (cur: Img[]) => Img[]) => void; refId: string; setRefId: (id: string) => void; range: [number, number];
  shapes: Shape[]; colors: Record<string, string>; align: boolean; setAlign: (v: boolean) => void; aligning: boolean;
  onFiles: (f: File[]) => void; errors: string[]; realign: () => void;
}) {
  const pending = imgs.filter((i) => !i.m);
  const ready = imgs.filter((i) => i.m);
  const pair = imgs.find((i) => i.raw && i.pairCsv);
  const calib = loadCalib();
  const [calMsg, setCalMsg] = useState("");
  const patch = (id: string, p: Partial<Img>) => setImgs((cur) => cur.map((x) => (x.id === id ? { ...x, ...p } : x)));
  const applyColor = (ids: string[], c: ColorCalib) => setImgs((cur) => cur.map((x) => {
    if (!ids.includes(x.id) || !x.color) return x;
    try {
      const { m, unmatched } = colorToMatrix(x.color.img, c);
      return { ...x, m, color: { ...x.color, calib: c }, meta: { calibracion: `barra ${c.tStart}–${c.tEnd} °C` },
        warn: [unmatched > 0.05 ? `${(unmatched * 100).toFixed(0)} % de píxeles sin color reconocible (textos, cursores o colores fuera de la barra)` : "",
          "los textos fijos de la imagen (escala, fecha, logo) cuentan como temperaturas y pueden confundir la alineación: no pongas ROI sobre ellos y revisa el corrimiento"].filter(Boolean).join("; ") };
    } catch { return x; }
  }));
  const recalibrate = () => {
    if (!pair?.raw || !pair.pairCsv) return;
    const c = fitCalib(pair.raw, pair.pairCsv, `${pair.meta?.modelo ?? "cámara"} · ajuste con ${pair.file}`);
    saveCalib(c);
    setImgs((cur) => cur.map((x) => (x.source === "radiometrico" && x.raw ? { ...x, m: rawToMatrix(x.raw, c).m, meta: { ...x.meta, calibracion: c.label }, warn: undefined } : x)));
    setCalMsg(`Calibración guardada en este navegador: error RMS ${c.rms.toFixed(3)} °C contra el CSV.`);
  };

  return (
    <>
      <Card title="1 · Termogramas" subtitle={`${imgs.length} imágenes${ready[0] ? ` de ${ready[0].m!.w}×${ready[0].m!.h} px` : ""}. Ponles nombre y elige la referencia del ΔT; las demás se alinean con ella por sus bordes. Revisa que las ROI caigan en el mismo lugar y corrige con las flechas si el participante cambió de postura.`}>
        <div className="row-between">
          <label className="check"><input type="checkbox" checked={align} onChange={(e) => setAlign(e.target.checked)} /> Alinear con la referencia {aligning && <span className="muted small">(calculando…)</span>}</label>
          <div className="btn-row">
            <label className="btn">Agregar archivos<input type="file" multiple hidden accept={ACCEPT} onChange={(e) => onFiles([...(e.target.files ?? [])])} /></label>
            <button className="btn" onClick={() => { if (confirm("¿Quitar todas las imágenes? Las ROI se conservan.")) setImgs(() => []); }}>Quitar todas</button>
          </div>
        </div>
        {errors.map((e) => <p key={e} className="error-text">{e}</p>)}
        <div className="thumbs">
          {ready.map((im) => (
            <figure key={im.id} className={`thumb ${im.id === refId ? "is-ref" : ""}`}>
              <ThermalCanvas m={im.m!} range={range} shapes={shapes} colors={colors} shift={im.shift} label={`Termograma ${im.label} con las ROI`} />
              <figcaption>
                <input value={im.label} maxLength={16} aria-label={`Nombre de ${im.file}`} onChange={(e) => patch(im.id, { label: e.target.value })} />
                <span className="mono small muted" title={im.file}>{im.file}</span>
                <span className="small"><span className="chip small-chip src-chip">{SOURCE_LABEL[im.source]}</span></span>
                <span className="small muted">{im.id === refId ? "referencia" : im.manual ? <>ajuste manual {im.shift.dx}, {im.shift.dy} px</>
                  : im.score === null ? "sin alinear" : <>corrimiento {im.shift.dx}, {im.shift.dy} px{im.score < 0.4 && <span className="warn-text"> · dudoso, revísalo</span>}</>}</span>
                {im.warn && <span className="small warn-text">{im.warn}</span>}
                {im.id !== refId && (
                  <span className="btn-row nudge" aria-label={`Ajustar alineación de ${im.label}`}>
                    {([["←", -1, 0], ["→", 1, 0], ["↑", 0, -1], ["↓", 0, 1]] as const).map(([t, ddx, ddy]) => (
                      <button key={t} className="btn" aria-label={`Mover las ROI 1 px ${t}`}
                        onClick={() => patch(im.id, { manual: true, shift: { dx: im.shift.dx + ddx, dy: im.shift.dy + ddy } })}>{t}</button>
                    ))}
                    {im.manual && <button className="btn" onClick={() => { patch(im.id, { manual: false }); realign(); }}>Auto</button>}
                  </span>
                )}
                <span className="btn-row">
                  {im.id !== refId && <button className="btn" onClick={() => setRefId(im.id)}>Referencia</button>}
                  <button className="btn" title="Matriz de temperaturas en CSV (punto decimal)" onClick={() => download(`${stem(im.file)}_matriz.csv`, matrixToCsv(im.m!), "text/csv")}>CSV</button>
                  <button className="btn" aria-label={`Quitar ${im.label}`} onClick={() => setImgs((cur) => cur.filter((x) => x.id !== im.id))}>✕</button>
                </span>
              </figcaption>
            </figure>
          ))}
        </div>
        {ready.length > 0 && <ColorBar range={range} />}
        {(pair || localStorage.getItem("termo_calib")) && imgs.some((i) => i.raw) && (
          <details className="table-toggle">
            <summary>Calibración del JPG radiométrico</summary>
            <p className="small">Actual: <strong>{calib.label}</strong>, válida entre {calib.rawMin} y {calib.rawMax} cuentas.
              {pair ? ` Subiste ${pair.file} con su JPG: puedes ajustar la conversión con ese par (útil si cambiaste la emisividad o la cámara).` : " Para recalibrar, sube un CSV junto con su JPG."}</p>
            <div className="btn-row">
              {pair && <button className="btn" onClick={recalibrate}>Recalibrar con {pair.file}</button>}
              {localStorage.getItem("termo_calib") && <button className="btn" onClick={() => { saveCalib(null); setCalMsg("Se volvió a la calibración de fábrica (S01). Vuelve a subir los JPG para aplicarla."); }}>Volver a la de fábrica</button>}
            </div>
            {calMsg && <p className="small">{calMsg}</p>}
          </details>
        )}
      </Card>

      {pending.length > 0 && (
        <Card title="Calibrar imágenes por color" subtitle={`${pending.length} imagen(es) sin datos de temperatura. Indica dónde está la barra de colores y qué temperaturas marca; luego entran al análisis.`}>
          <ColorCalibCard key={pending[0].id} im={pending[0]} others={pending.length - 1}
            onApply={(c) => applyColor([pending[0].id], c)} onApplyAll={(c) => applyColor(pending.map((p) => p.id), c)} />
        </Card>
      )}
    </>
  );
}
