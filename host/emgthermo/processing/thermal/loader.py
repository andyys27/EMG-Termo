"""Lectura de la exportación de AnalyzIR / FOTRIC TK6.

CSV de matriz ("global(s).csv"): una fila por renglón de la imagen (288 × 384 en la TK6), sin
encabezado. AnalyzIR con configuración regional en español escribe la coma decimal y también usa
la coma como separador, de modo que «23,2,23,4» son dos valores (23.2 y 23.4). Siempre hay un
solo decimal, lo que permite reconstruir los pares. También se aceptan CSV con «;» como separador
o con punto decimal, por si se cambia la configuración del programa.

JPG (IR_*.jpg): contiene dos JPEG concatenados: la imagen térmica con paleta y textos
(640 × 480, solo para mirar, no radiométrica) y la foto visible de la cámara. Sirve para
ubicar las ROI; las temperaturas se toman siempre del CSV.
"""
from __future__ import annotations

import io
import re
from pathlib import Path

import numpy as np

SOI = b"\xff\xd8\xff"


class ThermalFormatError(ValueError):
    pass


def _parse_line(line: str, mode: str) -> list[float]:
    line = line.strip().rstrip(",;")
    if mode == "semicolon":
        return [float(v.replace(",", ".")) for v in line.split(";")]
    if mode == "dot":
        return [float(v) for v in line.split(",")]
    p = line.split(",")  # mode == "comma_pairs"
    if len(p) % 2 or any(len(p[i + 1]) != 1 or not p[i + 1].isdigit() for i in range(0, len(p), 2)):
        raise ThermalFormatError("no se pudieron reconstruir los pares entero,decimal")
    return [float(f"{p[i]}.{p[i + 1]}") for i in range(0, len(p), 2)]


def detect_mode(sample: str) -> str:
    if ";" in sample:
        return "semicolon"
    if "." in sample:
        return "dot"
    return "comma_pairs"


def read_matrix_csv(path: str | Path) -> np.ndarray:
    """Matriz de temperaturas (°C) con forma (alto, ancho)."""
    path = Path(path)
    lines = [ln for ln in path.read_text(encoding="utf-8-sig", errors="replace").splitlines() if ln.strip()]
    if not lines:
        raise ThermalFormatError(f"{path}: archivo vacío")
    mode = detect_mode(lines[0])
    try:
        rows = [_parse_line(ln, mode) for ln in lines]
    except (ValueError, ThermalFormatError) as e:
        raise ThermalFormatError(f"{path}: formato no reconocido ({e})") from e
    widths = {len(r) for r in rows}
    if len(widths) != 1:
        raise ThermalFormatError(f"{path}: renglones de distinta longitud {sorted(widths)[:5]}")
    m = np.asarray(rows, dtype=float)
    if not (-30 < np.nanmin(m) and np.nanmax(m) < 150):
        raise ThermalFormatError(f"{path}: temperaturas fuera de rango ({m.min()}–{m.max()} °C)")
    return m


def split_jpg(path: str | Path) -> list[bytes]:
    """Separa los JPEG concatenados dentro del archivo de la cámara."""
    data = Path(path).read_bytes()
    starts = [m.start() for m in re.finditer(rb"\xff\xd8\xff[\xdb\xe0-\xef]", data)]
    return [data[a:b] for a, b in zip(starts, starts[1:] + [len(data)])]


def read_jpg(path: str | Path):
    """(imagen_térmica, foto_visible | None) como arreglos RGB de numpy."""
    from PIL import Image

    parts = split_jpg(path)
    if not parts:
        raise ThermalFormatError(f"{path}: no es un JPEG")
    imgs = []
    for p in parts[:2]:
        try:
            imgs.append(np.asarray(Image.open(io.BytesIO(p)).convert("RGB")))
        except Exception:  # noqa: BLE001  La foto visible es opcional
            imgs.append(None)
    return imgs[0], (imgs[1] if len(imgs) > 1 else None)


def paired_jpg(csv_path: str | Path) -> Path | None:
    """JPG de la misma captura: mismo nombre, o el único IR_*.jpg de la carpeta."""
    csv_path = Path(csv_path)
    same = csv_path.with_suffix(".jpg")
    if same.exists():
        return same
    jpgs = sorted(csv_path.parent.glob("*.jpg"))
    return jpgs[0] if len(jpgs) == 1 else None
