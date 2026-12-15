import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

const backend = process.env.CLASSROOM_PROXY_TARGET ?? "http://127.0.0.1:4318";
// Keep the browser-facing Host, just like nginx, for same-origin write checks.
const service = { target: backend, changeOrigin: false };
const proxy = {
  "/api/classroom": service,
  "/api/study": service,
  "/api/slides": service,
};

export default defineConfig({
  base: "./",
  plugins: [react()],
  server: {
    proxy,
    fs: {
      deny: [
        ".env",
        ".env.*",
        "*.{crt,pem}",
        "**/.git/**",
        "**/private/**",
        "**/tests/**",
        "**/classroom/**",
        "**/scripts/**",
      ],
    },
  },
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
