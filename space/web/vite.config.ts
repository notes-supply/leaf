import { defineConfig } from "vite";
import solid from "vite-plugin-solid";

export default defineConfig({
  plugins: [solid()],
  build: { target: "es2023", chunkSizeWarningLimit: 1200 },
  server: { port: 4417, strictPort: true, allowedHosts: true },
});
