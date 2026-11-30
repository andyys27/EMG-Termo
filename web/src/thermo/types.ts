import type { Matrix, Shape } from "./core";
import type { ColorCalib, RawImage, Source } from "./sources";

/** Una imagen cargada. `m` es null mientras una imagen por color espera su calibración. */
export interface Img {
  id: string; file: string; label: string; source: Source; m: Matrix | null;
  photo?: string; meta?: Record<string, string | number>; warn?: string;
  raw?: RawImage; pairCsv?: Matrix; // JPG radiométrico con su CSV: permite recalibrar
  color?: { img: ImageData; calib: ColorCalib };
  shift: { dx: number; dy: number }; score: number | null; manual?: boolean;
}
export type Ready = Img & { m: Matrix };
export const isReady = (i: Img): i is Ready => i.m !== null;

export const download = (name: string, text: string, type: string) => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type }));
  a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
};
export const stem = (f: string) => f.replace(/\.[^.]+$/, "");
export type { Shape };
