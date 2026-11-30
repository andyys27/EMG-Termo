/**
 * Contraseña del sitio (Vercel Routing Middleware, funciona en el plan Hobby).
 * Autenticación básica HTTP sobre TODAS las rutas, incluido /data/*.json.
 * Configurar en Vercel → Settings → Environment Variables:
 *   DASHBOARD_USER (opcional, por defecto "equipo4") y DASHBOARD_PASSWORD (obligatoria).
 * Sin DASHBOARD_PASSWORD el sitio responde 503: nunca queda abierto por olvido.
 */
import { next } from "@vercel/functions";

export const config = { matcher: "/:path*" };

export default function middleware(request: Request) {
  const password = process.env.DASHBOARD_PASSWORD;
  const user = process.env.DASHBOARD_USER || "equipo4";
  if (!password) {
    return new Response("Sitio no configurado: falta DASHBOARD_PASSWORD", { status: 503 });
  }
  const header = request.headers.get("authorization") || "";
  const [scheme, encoded] = header.split(" ");
  if (scheme === "Basic" && encoded) {
    const decoded = atob(encoded);
    const i = decoded.indexOf(":");
    if (i >= 0 && safeEqual(decoded.slice(0, i), user) && safeEqual(decoded.slice(i + 1), password)) {
      return next();
    }
  }
  return new Response("Acceso restringido", {
    status: 401,
    headers: { "WWW-Authenticate": 'Basic realm="EMG-Termo", charset="UTF-8"' },
  });
}

/** Comparación en tiempo constante para no filtrar la contraseña por tiempos de respuesta. */
function safeEqual(a: string, b: string) {
  let diff = a.length ^ b.length;
  for (let i = 0; i < Math.max(a.length, b.length); i++) {
    diff |= (a.charCodeAt(i) || 0) ^ (b.charCodeAt(i) || 0);
  }
  return diff === 0;
}
