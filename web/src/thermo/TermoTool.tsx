import { useEffect, useMemo, useState } from "react";
import { commonRange, estimateShift, roiPixels, statsOf, type Shape, type Stats } from "./core";
import Imagenes, { Dropzone } from "./Imagenes";
import { loadFiles } from "./load";
import Regiones from "./Regiones";
import Resultados from "./Resultados";
import { ROI_SLOTS } from "./ThermalCanvas";
import { isReady, stem, type Img, type Ready } from "./types";
import type { TermoState } from "./project";
import { colorToMatrix } from "./sources";

/** Lo que la herramienta entrega al modo combinado: imágenes listas, referencia y estadísticos por ROI. */
export interface TermoOutput { imgs: Ready[]; ref: Ready; rois: string[]; colors: Record<string, string>; stats: Record<string, Record<string, Stats | null>> }

const KEY = "termo_shapes";
/** Lee las ROI guardadas; acepta el formato anterior (solo rectángulos, sin `type`). */
const loadShapes = (): Shape[] => {
  try {
    return (JSON.parse(localStorage.getItem(KEY) || localStorage.getItem("termo_rois") || "[]") as Shape[]).map((s) => ({ ...s, type: s.type ?? "rect" } as Shape));
  } catch { return []; }
};

/** Herramienta independiente: termogramas de cualquier cámara (CSV, JPG radiométrico o imagen por color)
 *  → regiones (rectángulos o polígonos) → métricas, histogramas, perfiles y mapas de diferencias. */
export default function TermoTool({ onOutput, initial, onState }: {
  onOutput?: (o: TermoOutput | null) => void; initial?: TermoState; onState?: (s: TermoState) => void;
} = {}) {
  const [imgs, setImgs] = useState<Img[]>([]);
  const [sources, setSources] = useState<File[]>([]); // Archivos originales, para guardar el análisis
  const [refId, setRefId] = useState(initial?.refId ?? "");
  const [shapes, setShapes] = useState<Shape[]>(() => initial?.shapes ?? loadShapes());
  const [align, setAlign] = useState(initial?.align ?? true);
  const [aligning, setAligning] = useState(false);
  const [run, setRun] = useState(0);
  const [errs, setErrs] = useState<string[]>([]);
  useEffect(() => { localStorage.setItem(KEY, JSON.stringify(shapes)); }, [shapes]);

  const ready = imgs.filter(isReady);
  const ref = ready.find((i) => i.id === refId) ?? ready[0];
  const range = useMemo(() => commonRange(ready.map((i) => i.m)), [ready.map((i) => i.id + i.m.data.length).join()]); // eslint-disable-line react-hooks/exhaustive-deps
  const rois = shapes.filter((r) => r.kind === "roi");
  const colors = Object.fromEntries(rois.map((r, i) => [r.name, ROI_SLOTS[i % ROI_SLOTS.length]]));
  const readyKey = ready.map((i) => i.id).join();

  // Alineación de cada imagen con la de referencia (en segundo plano para no congelar la página)
  useEffect(() => {
    if (!ref) return;
    let cancel = false;
    setAligning(true);
    (async () => {
      const out = new Map<string, { shift: { dx: number; dy: number }; score: number | null }>();
      for (const im of ready) {
        await new Promise((r) => setTimeout(r, 0));
        if (cancel) return;
        if (im.manual && im.id !== ref.id) continue;
        if (im.id === ref.id || !align || im.m.w !== ref.m.w || im.m.h !== ref.m.h) out.set(im.id, { shift: { dx: 0, dy: 0 }, score: null });
        else { const s = estimateShift(ref.m, im.m, 40); out.set(im.id, { shift: { dx: s.dx, dy: s.dy }, score: s.score }); }
      }
      if (!cancel) {
        setImgs((cur) => cur.map((c) => { const o = out.get(c.id); return o && !c.manual ? { ...c, ...o } : c; }));
        setAligning(false);
      }
    })();
    return () => { cancel = true; };
  }, [ref?.id, align, readyKey, run]); // eslint-disable-line react-hooks/exhaustive-deps

  // Reabrir un análisis guardado: mismos archivos y los ajustes de cada imagen
  useEffect(() => {
    if (!initial) return;
    (async () => {
      const { imgs: loaded, errors } = await loadFiles(initial.files, 0);
      const byId = new Map(initial.images.map((x) => [x.id, x]));
      setSources(initial.files);
      setErrs(errors);
      setImgs(loaded.map((im) => {
        const s = byId.get(im.id);
        if (!s) return im;
        let out: Img = { ...im, label: s.label };
        if (s.manual) out = { ...out, manual: true, shift: s.manual };
        if (s.color && out.color) {
          try { out = { ...out, m: colorToMatrix(out.color.img, s.color).m, color: { ...out.color, calib: s.color } }; } catch { /* queda pendiente */ }
        }
        return out;
      }));
    })();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    // Solo los archivos de las imágenes que siguen cargadas (y su JPG o CSV pareado)
    const stems = new Set(imgs.map((im) => stem(im.file)));
    onState?.({ files: sources.filter((f) => stems.has(stem(f.name))), align, refId: ref?.id ?? refId, shapes,
      images: imgs.map((im) => ({ id: im.id, label: im.label, manual: im.manual ? im.shift : undefined, color: im.color && im.m ? im.color.calib : undefined })) });
  }, [imgs, sources, align, refId, shapes]); // eslint-disable-line react-hooks/exhaustive-deps

  const onFiles = async (files: File[]) => {
    setSources((cur) => [...cur, ...files.filter((f) => !cur.some((c) => c.name === f.name && c.size === f.size))]);
    const { imgs: add, errors } = await loadFiles(files, imgs.length);
    const size = ready[0]?.m ?? add.find(isReady)?.m;
    const ok = add.filter((a) => !a.m || !size || (a.m.w === size.w && a.m.h === size.h));
    const wrong = add.filter((a) => !ok.includes(a)).map((a) => `${a.file}: mide ${a.m!.w}×${a.m!.h} y las demás ${size!.w}×${size!.h}; analiza cada tamaño por separado`);
    setErrs([...errors, ...wrong]);
    setImgs((cur) => [...cur, ...ok.filter((a) => !cur.some((c) => c.id === a.id))]);
  };

  // Una imagen por color recién calibrada puede tener otro tamaño: avisar y dejarla fuera
  const sizeMismatch = ready.filter((i) => ref && (i.m.w !== ref.m.w || i.m.h !== ref.m.h));
  const usable = ready.filter((i) => !sizeMismatch.includes(i));
  const unique = new Set(shapes.map((r) => r.name)).size === shapes.length;

  // Estadísticos para el modo combinado (la vista de resultados calcula los suyos)
  useEffect(() => {
    if (!onOutput) return;
    if (!ref || !rois.length || !unique) { onOutput(null); return; }
    const stats = Object.fromEntries(usable.map((im) => {
      const px = roiPixels(im.m.w, im.m.h, shapes, im.shift.dx, im.shift.dy);
      return [im.id, Object.fromEntries(rois.map((r) => [r.name, statsOf(im.m, px[r.name])]))];
    }));
    onOutput({ imgs: usable, ref, rois: rois.map((r) => r.name), colors, stats });
  }, [usable.map((i) => `${i.id}:${i.label}:${i.shift.dx},${i.shift.dy}:${i.m.data.length}`).join(), ref?.id, JSON.stringify(shapes)]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!imgs.length) return <Dropzone onFiles={onFiles} errors={errs} />;
  return (
    <>
      <Imagenes imgs={imgs} setImgs={setImgs} refId={ref?.id ?? ""} setRefId={setRefId} range={range} shapes={shapes} colors={colors}
        align={align} setAlign={setAlign} aligning={aligning} onFiles={onFiles} errors={[...errs, ...sizeMismatch.map((i) => `${i.file}: tamaño distinto a la referencia (${i.m.w}×${i.m.h}); no entra en el análisis`)]}
        realign={() => setRun((n) => n + 1)} />
      {ref && <Regiones m={ref.m} refLabel={ref.label} range={range} shapes={shapes} setShapes={setShapes} colors={colors} photo={ref.photo} onError={(e) => setErrs([e])} />}
      {ref && rois.length > 0 && unique && <Resultados imgs={usable} ref={ref} shapes={shapes} colors={colors} range={range} />}
    </>
  );
}
