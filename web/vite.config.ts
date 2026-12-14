import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const backend = process.env.CLASSROOM_PROXY_TARGET ?? "http://127.0.0.1:4318";
const proxy = { "/api/classroom": backend, "/api/study": backend };

export default defineConfig({
  base: "./",
  plugins: [react()],
  server: { proxy },
  preview: { proxy },
  build: {
    rollupOptions: {
      output: {
        manualChunks: {
          react: ["react", "react-dom"],
          graphics: ["pixi.js"],
          animation: ["gsap"],
          math: ["katex"],
        },
      },
    },
  },
});
