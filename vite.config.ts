import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// The board is a static app; `pinwall open` serves dist/ next to a wall folder.
// In dev, point the API at a running `pinwall open` with PINWALL_API.
export default defineConfig({
  root: "board",
  plugins: [react()],
  build: { outDir: "../dist", emptyOutDir: true },
  server: { port: 4901, proxy: { "/api": process.env.PINWALL_API || "http://localhost:4900", "/wall": process.env.PINWALL_API || "http://localhost:4900" } },
});
