import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite-plus";

export default defineConfig({
  plugins: [svelte()],
  build: { outDir: "dist", emptyOutDir: true },
  server: {
    // The match server runs locally with `npm run dev -w apps/server` (wrangler dev).
    proxy: { "/api": { target: "http://localhost:8787", ws: true } },
  },
});
