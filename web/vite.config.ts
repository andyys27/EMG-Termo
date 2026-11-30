import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Inicio carga solo lo suyo; Resultados (gráficas), Analizar y Captura se cargan al abrirlas.
export default defineConfig({ plugins: [react()], build: { chunkSizeWarningLimit: 600 } });
