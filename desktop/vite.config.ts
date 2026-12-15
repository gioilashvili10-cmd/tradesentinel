import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// Fixed dev port so `tauri dev` can find the frontend. The WebView2 runtime on Windows 10/11 supports ES2022.
export default defineConfig({
  plugins: [react()],
  clearScreen: false,
  server: { port: 1420, strictPort: true },
  build: { target: "es2022", outDir: "dist", emptyOutDir: true },
});
