# EMG-Termo

Sistema para registrar **electromiografía de superficie (EMG)** con un nodo inalámbrico propio y analizarla junto con **termografía infrarroja** de la misma sesión. Incluye el circuito, el firmware, la captura y el procesamiento en Python, y un sitio web para consultar resultados, capturar en vivo y analizar archivos de otros equipos.

Proyecto de Bioinstrumentación (BI2005, Equipo 4). El estudio piloto registró el vasto lateral (VL) y el bíceps femoral (BF) durante sentadillas parciales con peso corporal.

<p align="center">
  <img src="docs/img/sitio_inicio.png" alt="Página de inicio del sitio EMG-Termo" width="720">
</p>

## Qué hace

| Parte | Qué hace |
| --- | --- |
| **Nodo EMG** | Dos canales analógicos (AD620, aislamiento ISO124, filtros 5–312 Hz y notch de 60 Hz) digitalizados por una ESP32-C3 a 2000 muestras/s por canal y enviados por Wi-Fi (UDP, con CRC y número de secuencia). |
| **Captura** | Conexión al nodo, sincronía de relojes, marcas de etapas y termogramas, control de calidad. Desde la terminal o desde la página web a través de un agente local. |
| **Procesamiento** | Filtrado, RMS, envolvente, repeticiones, fases, fatiga (frecuencia mediana), inicio de la activación, corrección de fuga entre canales, ROI térmicas alineadas, ΔT e integración EMG–temperatura. Un comando regenera todo y deja un registro de reproducibilidad. |
| **Sitio web** | Resultados de la sesión publicada, captura en vivo con el circuito y una herramienta para analizar EMG y termografía de **cualquier equipo**, sin instalar nada. |

## Imágenes

**Captura en vivo** (aquí con el nodo simulado): señal de ambos canales y los pasos del protocolo.

<img src="docs/img/captura_en_vivo.png" alt="Captura en vivo con la señal de dos canales y los pasos del protocolo" width="720">

**Resultados de la sesión**: activación por fase de la repetición en las 60 sentadillas.

<img src="docs/img/sitio_resultados_fases.png" alt="Diagramas de caja y patrón de activación por fase" width="720">

**Analizar**: cualquier CSV de EMG (EMG-Termo, OpenBCI, BITalino, Delsys o genérico), con etapas y repeticiones detectadas…

<img src="docs/img/analizar_emg_senal.png" alt="Señal EMG con etapas marcadas y repeticiones" width="720">

<img src="docs/img/analizar_emg_fatiga.png" alt="Activación por repetición y tendencia de la frecuencia mediana" width="720">

…y EMG con termografía en una línea de tiempo común.

<img src="docs/img/analizar_combinado.png" alt="RMS de cada músculo y ΔT de cada región en la misma línea de tiempo" width="720">

> Las imágenes no muestran termogramas de la participante: por el consentimiento informado, las imágenes térmicas y las señales crudas no se publican.

## Arquitectura

```
Electrodos ─▶ Circuito analógico (2 canales) ─▶ ESP32-C3 ──Wi-Fi 2.4 GHz──▶ Computadora
              AD620 · ISO124 · filtros · DRL     ADC 12 bits     UDP datos       ├─ Python (emgthermo): captura,
              baterías de 9 V                    2 kHz/canal     TCP control     │  QC, procesamiento, informe
                                                                                 ├─ Agente local ◀──▶ página web
Cámara FOTRIC TK6 ─▶ termogramas (CSV o JPG radiométrico) ──────────────────────┘
```

## Estructura

```
config/       Protocolo (protocol_squat.yaml), plantillas de captura (protocols/), dispositivos, ROI térmicas
firmware/     Firmware del nodo EMG (PlatformIO, ESP32-C3)
host/         Paquete Python emgthermo: captura, agente local, procesamiento EMG y térmico, QC
analysis/     Comandos: make_report.py, análisis térmico, informe, verificación de cifras, exportación al sitio
web/          Sitio (React + Vite, para Vercel); ver web/README.md
docs/         Plan de trabajo e informe (Métodos, Resultados, Discusión, Conclusiones, Anexo de procedencia)
tests/        Pruebas del paquete Python
data/         Sesiones (no se versiona)
```

## Uso

### Entorno de Python

```bash
python -m venv .venv
source .venv/bin/activate                    # Windows: .venv\Scripts\activate
pip install -e ".[report,agent,dev]"
pytest                                       # 28 pruebas; usan un nodo simulado, sin hardware
```

### Firmware

```bash
cd firmware/emg_node
cp include/secrets.h.example include/secrets.h   # red Wi-Fi (2.4 GHz) del hotspot
pio run -t upload
pio device monitor                               # muestra la IP del nodo
```

### Capturar una sesión

Desde la página web (pestaña **Captura**), con el agente local en la computadora del laboratorio:

```bash
python -m emgthermo.agent --origin https://emg-termo.vercel.app
```

El agente imprime un token que se pega una vez en la página. La captura sigue una plantilla de protocolo (la del estudio u otra creada en la pestaña **Protocolos**) o el modo libre. Detalles en [web/README.md](web/README.md).

Desde la terminal, como respaldo:

```bash
python -m emgthermo.launcher.run_session --subject S02 --host <IP del nodo>
python -m emgthermo.launcher.run_session --sim --auto --time-scale 0.1 --subject TEST   # sin hardware
```

Cada sesión queda en `data/<sujeto>_<fecha>/` con `emg_raw.csv`, `events.csv`, `session.json` y `thermal/`.

### Procesar e informe

```bash
python analysis/make_report.py                       # todas las sesiones de data/
python analysis/check_provenance.py                  # compara cada cifra del informe con los datos
python analysis/export_dashboard.py                  # resultados agregados para el sitio
```

`make_report.py` corre el QC, el pipeline EMG, la termografía y la integración, copia las figuras del informe y genera `Informe_<sujeto>.md/.html/.docx` y `reproducibilidad.json` (commit, huellas SHA-256 de datos y configuración, versiones).

### Sitio web

```bash
cd web && npm install && npm run dev
```

Se publica en Vercel con `web` como directorio raíz, con acceso público (ver [web/README.md](web/README.md)). La pestaña **Analizar** funciona sin agente ni instalación: los archivos se procesan en el navegador, el análisis se puede guardar en un archivo `.emgtermo` y reabrir, e imprimir como informe.

## Estudio piloto (S01)

Una participante, 3 series de 20 sentadillas parciales, 7 termogramas de la vista anterior de los muslos. Resultados principales (detalle en [docs/](docs/)):

- El RMS del VL fue máximo en la fase de pico de la repetición: 84.1 % de la referencia, frente a 27.2 % al inicio y 54.9 % en la recuperación.
- El BF se activó al mismo tiempo que el VL pero con menor amplitud (0.31 frente a 0.52 mV en las series), compatible con co-contracción. Los canales son independientes (r ≈ 0 entre canales).
- Fatiga solo en el BF: su frecuencia mediana bajó de 46.3 a 44.4 y 43.1 Hz en las tres series; la del VL no mostró tendencia (43.0, 41.1 y 43.2 Hz).
- Sala a 23 °C. La piel sobre el VL no se calentó: se enfrió 0.29 °C después de las series y 0.58 °C al final, más que el muslo de control (0.13 y 0.23 °C).
- La transmisión perdió el 0.11 % de las tramas (hueco máximo de 130 ms).

Las limitaciones principales están en el informe: un solo participante, CVM no válida como referencia, artefacto de movimiento, fases y latencia aproximadas sin ángulo de rodilla, escala de amplitud nominal, huecos de transmisión, termografía con encuadre variable y ROI de control en la pierna lesionada.

## Datos y privacidad

- `data/` no se versiona: ahí están las señales crudas, los termogramas y los datos del participante (solo con código, sin nombre).
- El sitio publica únicamente resultados agregados (`web/public/data/*.json`), codificados y sin señales crudas ni termogramas; es de acceso público.
- El agente local escucha solo en `127.0.0.1` y exige un token; los datos de captura no salen de la computadora del laboratorio.
- El nodo EMG funciona con baterías y el lado del participante está aislado (ISO124): nada conectado a la persona se alimenta de la red eléctrica.
