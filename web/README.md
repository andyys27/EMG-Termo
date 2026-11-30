# EMG-Termo · sitio de resultados (Vercel)

Vista de consulta de solo lectura con los resultados agregados de cada sesión. React + Vite + Recharts,
sin servidor: lee `public/data/<sujeto>.json`, que genera `analysis/export_dashboard.py`.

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
