import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Recharts pesa ~600 KB sin comprimir; el sitio es una sola página, no vale la pena dividirlo.
export default defineConfig({ plugins: [react()], build: { chunkSizeWarningLimit: 900 } });
