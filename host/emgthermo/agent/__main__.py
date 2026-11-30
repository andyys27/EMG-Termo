"""Agente local de EMG-Termo: puente entre la página web y el nodo EMG.

  python -m emgthermo.agent [--port 8765] [--origin https://<tu-sitio>.vercel.app]

Escucha solo en 127.0.0.1. Al arrancar imprime un token: pégalo una vez en la pestaña «Captura» de la
página. El token se guarda en ~/.emgthermo/agent_token para no tener que copiarlo cada vez
(--new-token genera otro). La página de Vercel, o `npm run dev` en local, controla desde ahí la captura,
las marcas T1–T7, la termografía y el procesamiento; los datos se quedan en data/ de esta computadora.
"""
from __future__ import annotations

import argparse
import os
import secrets
import sys
from pathlib import Path

REPO = Path(__file__).resolve().parents[3]
DEV_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173", "http://localhost:4173", "http://127.0.0.1:4173"]


def load_token(new: bool) -> str:
    path = Path.home() / ".emgthermo" / "agent_token"
    if path.exists() and not new:
        tok = path.read_text().strip()
        if len(tok) >= 20:
            return tok
    path.parent.mkdir(parents=True, exist_ok=True)
    tok = secrets.token_urlsafe(24)
    path.write_text(tok)
    os.chmod(path, 0o600)
    return tok


def main(argv=None) -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--port", type=int, default=8765)
    ap.add_argument("--data-dir", default=str(REPO / "data"))
    ap.add_argument("--origin", action="append", default=[],
                    help="origen permitido además de los de desarrollo, p. ej. https://emg-termo.vercel.app "
                         "(también EMG_AGENT_ORIGINS, separados por comas)")
    ap.add_argument("--new-token", action="store_true", help="generar un token nuevo")
    a = ap.parse_args(argv)
    try:
        import uvicorn
    except ImportError:
        print("Falta instalar el agente: pip install -e '.[agent]'")
        return 1
    from .server import create_app

    origins = DEV_ORIGINS + a.origin + [o.strip() for o in os.environ.get("EMG_AGENT_ORIGINS", "").split(",") if o.strip()]
    token = load_token(a.new_token)
    data_dir = Path(a.data_dir)
    data_dir.mkdir(parents=True, exist_ok=True)
    print("EMG-Termo · agente local")
    print(f"  API:      http://127.0.0.1:{a.port}  (solo esta computadora)")
    print(f"  Datos:    {data_dir}")
    print(f"  Orígenes: {', '.join(origins)}")
    print(f"\n  Token (pégalo en la pestaña Captura de la página):\n\n    {token}\n")
    uvicorn.run(create_app(REPO, data_dir, token, origins), host="127.0.0.1", port=a.port, log_level="warning")
    return 0


if __name__ == "__main__":
    sys.exit(main())
