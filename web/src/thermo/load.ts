import { parseMatrixCsv, type Matrix } from "./core";
import { decodeImage, findRadiometric, guessBar, loadCalib, rawToMatrix, splitJpg } from "./sources";
import { stem, type Img } from "./types";

const isCsv = (f: File) => /\.(csv|txt)$/i.test(f.name);
const isImg = (f: File) => /\.(jpe?g|png|bmp|webp)$/i.test(f.name);

/** Convierte los archivos elegidos en imágenes. Por nombre base:
 *   CSV (+ JPG opcional como foto)      → fuente CSV (exacta); si el JPG es radiométrico se guarda el par
 *   JPG radiométrico sin CSV            → matriz decodificada del propio JPG
 *   imagen sin datos (PNG/JPG cualquiera) → pendiente de calibrar por color */
export async function loadFiles(files: File[], startIndex: number): Promise<{ imgs: Img[]; errors: string[] }> {
  const groups = new Map<string, File[]>();
  for (const f of files.filter((f) => isCsv(f) || isImg(f))) groups.set(stem(f.name), [...(groups.get(stem(f.name)) ?? []), f]);
  const errors: string[] = files.filter((f) => !isCsv(f) && !isImg(f)).map((f) => `${f.name}: tipo de archivo no reconocido`);
  const imgs: Img[] = [];
  const calib = loadCalib();
  for (const [base, fs] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], "es", { numeric: true }))) {
    const csv = fs.find(isCsv), pic = fs.find(isImg);
    const id = `${base}-${fs.map((f) => f.size).join("-")}`, label = `T${startIndex + imgs.length + 1}`;
    try {
      let photo: string | undefined, raw = null, pal: Blob | undefined;
      if (pic) {
        const buf = await pic.arrayBuffer();
        const parts = /\.jpe?g$/i.test(pic.name) ? splitJpg(buf) : [];
        if (parts.length > 1) photo = URL.createObjectURL(parts[parts.length - 1]);
        pal = parts[0] ?? pic;
        raw = /\.jpe?g$/i.test(pic.name) ? findRadiometric(buf) : null;
      }
      const base0 = { id, file: csv?.name ?? pic!.name, label, photo, shift: { dx: 0, dy: 0 }, score: null } as const;
      if (csv) {
        const m: Matrix = parseMatrixCsv(await csv.text());
        imgs.push({ ...base0, source: "csv", m, raw: raw ?? undefined, pairCsv: raw ? m : undefined, meta: raw?.meta });
      } else if (raw) {
        const { m, outOfRange } = rawToMatrix(raw, calib);
        const warn = [
          outOfRange > 0.02 ? `${(outOfRange * 100).toFixed(0)} % de los píxeles está fuera del rango calibrado: esas temperaturas son una extrapolación` : "",
          raw.meta.emisividad !== undefined && raw.meta.emisividad !== 0.98 && calib.label.includes("S01")
            ? `la imagen usa ε ${raw.meta.emisividad} y la calibración se hizo con ε 0.98: sube un par CSV+JPG para recalibrar` : "",
        ].filter(Boolean).join("; ");
        imgs.push({ ...base0, source: "radiometrico", m, raw, meta: { ...raw.meta, calibracion: calib.label }, warn: warn || undefined });
      } else if (pal) {
        const data = await decodeImage(pal);
        imgs.push({ ...base0, source: "color", m: null, color: { img: data, calib: guessBar(data) } });
      }
    } catch (e) { errors.push(`${base}: ${(e as Error).message}`); }
  }
  return { imgs, errors };
}
