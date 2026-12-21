import { defineConfig, normalizePath } from "vite";
import react from "@vitejs/plugin-react";

const backend = process.env.CLASSROOM_PROXY_TARGET ?? "http://127.0.0.1:4318";
// Keep the browser-facing Host, just like nginx, for same-origin write checks.
const service = { target: backend, changeOrigin: false };
const proxy = {
  "/api/classroom": service,
  "/api/study": service,
  "/api/slides": service,
};

// Match directories inside the web project. On macOS even a normal temporary
// checkout has /private/tmp in its absolute path. Escape glob punctuation in
// the checkout path (e.g. "Wave2D (2)") before adding directory patterns.
export function devDeny(root: string) {
  const base = normalizePath(root).replace(/[!*?()[\]{}+@]/g, "\\$&");
  return [
    ".env",
    ".env.*",
    "*.{crt,pem}",
    "**/.git/**",
    base + "/**/{private,tests,classroom,scripts,.wave2d}/**",
  ];
}

export default defineConfig({
  base: "./",
  plugins: [react()],
  server: {
    proxy,
    fs: { deny: devDeny(import.meta.dirname) },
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
