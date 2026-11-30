#!/usr/bin/env python3
"""Une las secciones del informe (docs/Informe - *.md) con las figuras en un solo documento.

  python analysis/build_report.py [--session data/S01_20261125_133815]

Salidas en <sesión>/processed/informe/ (fuera de git, porque incluye termogramas de la participante):
  Informe_S01.md    Markdown con las figuras enlazadas (Fig*.png en la misma carpeta)
  Informe_S01.html  Un solo archivo con las figuras incrustadas; Imprimir → Guardar como PDF
  Informe_S01.docx  Word, con tablas y figuras

Las figuras las copia analysis/make_report.py en processed/informe/; este script las coloca al final
de la subsección de Resultados correspondiente, numeradas y con su pie.
"""
from __future__ import annotations

import argparse
import base64
import re
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[1]
DOCS = REPO / "docs"

TITLE = ("Patrones temporales de activación del vasto lateral y del bíceps femoral y su relación con las fases "
         "del movimiento de la rodilla y la temperatura local de la piel durante series de sentadillas con peso "
         "corporal")
HEADER = [
    "Protocolo BI2005-EMG-Equipo 4 · Versión 2.0",
    "Isabella Céspedes Bobadilla · Andrés Guzmán Pérez · Galia Hernández Torres",
    "Tecnológico de Monterrey, Campus Guadalajara · Diciembre de 2026",
]

# (subsección de Resultados tras la que va, archivo, pie de figura)
FIGURES = [
    ("Calidad del registro", "Fig01_registro_EMG_completo.png",
     "Registro EMG completo del VL (izquierda) y del BF (derecha): señal cruda, filtrada (20–300 Hz), "
     "rectificada con su envolvente y RMS en ventanas de 500 ms. Las bandas de color marcan las etapas del "
     "protocolo y las líneas punteadas, el inicio de cada repetición (rojo = excluida)."),
    ("Activación por etapa", "Fig02_RMS_por_etapa.png",
     "RMS medio ± DE por etapa en mV (izquierda) y normalizado a la referencia de cada músculo (derecha)."),
    ("Activación por fase de la sentadilla", "Fig03_RMS_por_fase.png",
     "Distribución del RMS por fase (inicio, pico de contracción, recuperación) en las 49 repeticiones "
     "válidas. La línea discontinua indica el reposo."),
    ("Activación por fase de la sentadilla", "Fig04_patron_activacion_VL_BF.png",
     "Envolvente promedio (± DE) a lo largo de la repetición normalizada de 0 a 100 %, por serie y en total. "
     "Las bandas de color corresponden a las tres fases."),
    ("Frecuencia mediana y fatiga", "Fig05_MDF_por_serie.png",
     "Frecuencia mediana por repetición y su tendencia lineal en cada serie."),
    ("Termografía", "Fig06_termogramas_ROI.png",
     "Termogramas T1 a T7 de la vista anterior con las ROI (VL, rodilla y control) desplazadas según la "
     "alineación de cada captura. La pierna evaluada (derecha) aparece a la izquierda de la imagen."),
    ("Termografía", "Fig07_deltaT_por_ROI.png", "Cambio de temperatura de cada ROI respecto a T1."),
    ("Termografía", "Fig08_EMG_vs_temperatura.png",
     "ΔT del VL en cada momento frente al RMS normalizado (izquierda) y la frecuencia mediana (derecha) de "
     "la etapa EMG previa."),
]


def shift(md: str, levels: int) -> str:
    return re.sub(r"^(#+)", lambda m: "#" * min(6, len(m.group(1)) + levels), md, flags=re.M)


def read(name: str) -> str:
    return (DOCS / f"Informe - {name}.md").read_text().strip()


def assemble(fig_dir: Path) -> tuple[str, list[str]]:
    res = read("Resultados y limitaciones")
    res = res.split("\n## Resultados", 1)[1]
    resultados, limitaciones = ("## Resultados" + res).split("\n## Limitaciones", 1)
    limitaciones = "## Limitaciones" + limitaciones
    missing = []
    n = 0
    for sub, fname, caption in FIGURES:
        if not (fig_dir / fname).exists():
            missing.append(fname)
            continue
        n += 1
        block = f"\n![Figura {n}. {caption}]({fname})\n\n*Figura {n}. {caption}*\n"
        # Insertar al final de la subsección: antes del siguiente encabezado ### o ## que la sigue
        m = re.search(rf"^### {re.escape(sub)}\s*$", resultados, flags=re.M)
        if not m:
            missing.append(f"{fname} (sin subsección '{sub}')")
            continue
        nxt = re.search(r"^##+ ", resultados[m.end():], flags=re.M)
        pos = m.end() + nxt.start() if nxt else len(resultados)
        resultados = resultados[:pos].rstrip() + "\n" + block + "\n" + resultados[pos:]
    parts = [f"# {TITLE}", "", *[f"**{h}**" if i == 0 else h for i, h in enumerate(HEADER)], "",
             shift(read("Métodos"), 1), resultados.strip(), shift(read("Discusión"), 1),
             limitaciones.strip(), shift(read("Conclusiones"), 1), shift(read("Anexo de procedencia"), 1)]
    return "\n\n".join(parts) + "\n", missing


# --- HTML ------------------------------------------------------------------------------------
CSS = """
body{font-family:"Arial",sans-serif;font-size:11pt;line-height:1.45;max-width:46em;margin:2em auto;color:#111}
h1{font-size:16pt;text-align:center;margin-bottom:.4em} h2{font-size:14pt;margin-top:1.6em;border-bottom:1px solid #999}
h3{font-size:12pt;margin-top:1.2em} table{border-collapse:collapse;margin:.8em 0;font-size:9.5pt;width:100%}
th,td{border:1px solid #888;padding:3px 6px;text-align:left;vertical-align:top} th{background:#e8edf5}
img{max-width:100%;display:block;margin:.8em auto 0} p em:only-child{display:block;text-align:center;font-size:9.5pt}
code{font-size:9pt;background:#f2f2f2;padding:0 2px} blockquote{border-left:3px solid #999;margin-left:0;padding-left:1em}
body>p:nth-of-type(-n+4){text-align:center}
@media print{body{margin:0;max-width:none} h2{page-break-after:avoid} img,table{page-break-inside:avoid}}
"""


def to_html(md_text: str, fig_dir: Path) -> str:
    import markdown

    body = markdown.markdown(md_text, extensions=["tables", "sane_lists"])

    def embed(m):
        p = fig_dir / m.group(1)
        if not p.exists():
            return m.group(0)
        return f'src="data:image/png;base64,{base64.b64encode(p.read_bytes()).decode()}"'

    body = re.sub(r'src="([^"]+\.png)"', embed, body)
    return (f'<!doctype html><html lang="es"><head><meta charset="utf-8"><title>Informe S01</title>'
            f"<style>{CSS}</style></head><body>{body}</body></html>")


# --- DOCX ------------------------------------------------------------------------------------
INLINE = re.compile(r"(\*\*[^*]+\*\*|\*[^*]+\*|`[^`]+`)")


def add_runs(par, text: str) -> None:
    for tok in INLINE.split(text):
        if not tok:
            continue
        if tok.startswith("**"):
            par.add_run(tok[2:-2]).bold = True
        elif tok.startswith("`"):
            r = par.add_run(tok[1:-1])
            r.font.name = "Consolas"
        elif tok.startswith("*") and len(tok) > 2:
            par.add_run(tok[1:-1]).italic = True
        else:
            par.add_run(tok)


def to_docx(md_text: str, fig_dir: Path, out: Path) -> None:
    from docx import Document
    from docx.enum.text import WD_ALIGN_PARAGRAPH
    from docx.shared import Cm, Pt

    doc = Document()
    st = doc.styles["Normal"]
    st.font.name, st.font.size = "Arial", Pt(11)
    for s in doc.sections:
        s.left_margin = s.right_margin = Cm(2.5)
    lines = md_text.splitlines()
    i, n_header = 0, 0
    while i < len(lines):
        ln = lines[i]
        if not ln.strip():
            i += 1
            continue
        m = re.match(r"^(#+)\s+(.*)", ln)
        if m:
            lvl = len(m.group(1))
            h = doc.add_heading(m.group(2), level=min(lvl - 1, 4) if lvl > 1 else 0)
            if lvl == 1:
                h.alignment = WD_ALIGN_PARAGRAPH.CENTER
            i += 1
            continue
        img = re.match(r"^!\[[^\]]*\]\(([^)]+)\)", ln)
        if img:
            p = fig_dir / img.group(1)
            if p.exists():
                doc.add_picture(str(p), width=Cm(16))
                doc.paragraphs[-1].alignment = WD_ALIGN_PARAGRAPH.CENTER
            i += 1
            continue
        if ln.startswith("|"):
            rows = []
            while i < len(lines) and lines[i].startswith("|"):
                cells = [c.strip() for c in lines[i].strip().strip("|").split("|")]
                if not all(re.fullmatch(r":?-{3,}:?", c) for c in cells):
                    rows.append(cells)
                i += 1
            t = doc.add_table(rows=len(rows), cols=len(rows[0]))
            t.style = "Table Grid"
            for r, row in enumerate(rows):
                for c, txt in enumerate(row[:len(rows[0])]):
                    cell = t.cell(r, c)
                    cell.text = ""
                    add_runs(cell.paragraphs[0], txt)
                    for run in cell.paragraphs[0].runs:
                        run.font.size = Pt(9)
                        if r == 0:
                            run.bold = True
            doc.add_paragraph()
            continue
        lm = re.match(r"^(\s*)([-*]|\d+\.)\s+(.*)", ln)
        if lm:
            indent = len(lm.group(1)) // 4
            style = "List Number" if lm.group(2)[0].isdigit() else "List Bullet"
            if indent:
                style += f" {min(indent + 1, 3)}"
            add_runs(doc.add_paragraph(style=style), lm.group(3))
            i += 1
            continue
        if ln.startswith(">"):
            p = doc.add_paragraph()
            add_runs(p, ln.lstrip("> "))
            p.paragraph_format.left_indent = Cm(1)
            i += 1
            continue
        # Párrafo: líneas consecutivas sin formato especial
        buf = [ln]
        i += 1
        while i < len(lines) and lines[i].strip() and not re.match(r"^(#|\||!\[|\s*([-*]|\d+\.)\s|>)", lines[i]):
            buf.append(lines[i])
            i += 1
        p = doc.add_paragraph()
        add_runs(p, " ".join(buf))
        text = " ".join(buf)
        if n_header < len(HEADER) and text.strip("*") in HEADER:
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            n_header += 1
        elif re.fullmatch(r"\*Figura \d+\..*\*", text):
            p.alignment = WD_ALIGN_PARAGRAPH.CENTER
            for r in p.runs:
                r.font.size = Pt(9)
    doc.save(out)


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--session", default=str(REPO / "data" / "S01_20261125_133815"))
    a = ap.parse_args(argv)
    session = Path(a.session)
    fig_dir = session / "processed" / "informe"
    if not fig_dir.is_dir():
        print(f"Falta {fig_dir}: corre primero analysis/make_report.py")
        return 1
    subj = session.name.split("_")[0]
    md_text, missing = assemble(fig_dir)
    (fig_dir / f"Informe_{subj}.md").write_text(md_text)
    (fig_dir / f"Informe_{subj}.html").write_text(to_html(md_text, fig_dir))
    try:
        to_docx(md_text, fig_dir, fig_dir / f"Informe_{subj}.docx")
    except ImportError:
        print("python-docx no está instalado: se omite el .docx (pip install python-docx)")
    for f in missing:
        print(f"⚠ figura no incluida: {f}")
    print(f"Informe en {fig_dir}: Informe_{subj}.md, .html (para PDF) y .docx")
    return 0


if __name__ == "__main__":
    sys.exit(main())
