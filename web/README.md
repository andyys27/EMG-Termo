# EMG-Termo · sitio web (Vercel)

React + Vite + Recharts, sin servidor. Cuatro páginas:

- **Inicio** y **Resultados**: resultados agregados de la sesión publicada; leen `public/data/<sujeto>.json`,
  que genera `analysis/export_dashboard.py`.
- **Analizar**: EMG de cualquier equipo, termografía de cualquier cámara o ambos, procesados en el navegador
  (los archivos no se suben). El análisis se guarda en un archivo `.emgtermo` y se imprime como informe.
- **Captura**: control del circuito a través del agente local (abajo).

Resultados, Analizar y Captura se cargan solo al abrirlos.

## Actualizar los datos

```bash
python analysis/make_report.py            # regenera processed/ de las sesiones
python analysis/export_dashboard.py       # escribe web/public/data/S01.json e index.json
```

El JSON solo trae datos agregados y codificados (tablas, curvas promedio, ΔT por ROI). Nunca se exportan
señales crudas ni termogramas: el consentimiento promete acceso restringido y resultados agrupados.

## Probar en local

```bash
cd web
npm install
npm run dev        # http://localhost:5173 (sin contraseña: el middleware solo corre en Vercel)
npm run typecheck
```

## Publicar en Vercel (una vez)

1. En vercel.com → **Add New → Project** → importar el repositorio de GitHub.
2. **Root Directory**: `web`. Framework: Vite (se detecta solo).
3. **Settings → Environment Variables**:
   - `DASHBOARD_PASSWORD`: la contraseña del sitio (obligatoria; sin ella el sitio responde 503).
   - `DASHBOARD_USER`: el usuario (opcional; por defecto `equipo4`).
4. **Deploy**. Cada `git push` a `main` vuelve a publicar.

La contraseña la pide `middleware.ts` (autenticación básica HTTP) en todas las rutas, incluidos los JSON.
El sitio además envía `noindex` para que no aparezca en buscadores.

> Si el repositorio de GitHub es público, `web/public/data/*.json` también se puede leer desde GitHub.
> Son datos agregados y codificados, pero si se quiere que solo se vean con contraseña, el repositorio
> debe ser privado (Vercel puede desplegar repositorios privados).

## Captura desde la página (agente local)

La pestaña **Captura** controla el circuito, pero solo en la computadora del laboratorio: el navegador no
puede hablar directo con la ESP32, así que un agente local hace de puente.

```bash
pip install -e ".[agent]"                                        # una sola vez
python -m emgthermo.agent --origin https://<tu-sitio>.vercel.app # o sin --origin para `npm run dev`
```

1. El agente imprime un **token**; pégalo una vez en la pestaña Captura (se guarda en ese navegador).
2. **Registro**: sujeto, IP del nodo (o «Nodo simulado» para probar) y plantilla de protocolo → Conectar →
   «Ver señal (sin grabar)» para revisar electrodos → Medir offset → Iniciar grabación. El botón grande sigue
   los pasos de la plantilla y cada clic escribe la marca en `events.csv`; las «Marcas libres» permiten salir
   del guion o capturar sin protocolo. Señal en vivo, pérdida de tramas y RSSI. «Detener y guardar» cierra la
   sesión y corre el QC.
3. **Termografía**: arrastra la exportación de la cámara (.csv + .jpg), asigna el momento de cada matriz
   (los de la plantilla o uno propio), ajusta las ROI y pulsa «Analizar termografía».
4. **Protocolos**: crea, duplica o edita plantillas (etapas con rol, duración y termogramas antes o
   después de cada etapa). Se guardan en `config/protocols/`.
5. **Procesar**: corre `make_report.py` (QC, EMG, termografía, integración, informe). «Exportar para el
   sitio» escribe `web/public/data/<sujeto>.json`; después `git push` para que Vercel lo muestre.

Seguridad: el agente escucha solo en `127.0.0.1`, exige el token en cada petición y solo acepta los orígenes
de desarrollo y los que se pasen con `--origin`. Los datos crudos y los termogramas nunca salen de `data/`.
Usa Chrome o Edge (Safari no permite que una página https hable con programas locales).
El lanzador por terminal (`python -m emgthermo.launcher.run_session`) sigue funcionando como respaldo.
