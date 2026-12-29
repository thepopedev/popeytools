import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react";

/**
 * Normalizes Vite's emitted index.html for classic (non-module) script loading
 * under file:// inside CEP 12 (Chromium 99).
 */
function cepClassicHtmlPlugin(): Plugin {
  return {
    name: "motion-suite-cep-classic-html",
    apply: "build",
    enforce: "post",
    transformIndexHtml(html) {
      let transformed = html.replace(
        /<script\b([^>]*?)\btype=["']module["']([^>]*?)><\/script>/gi,
        (_match, before: string, after: string) => {
          const attrs = `${before} ${after}`
            .replace(/\bcrossorigin(?:=["'][^"']*["'])?/gi, "")
            .replace(/\s+/g, " ")
            .trim();
          return `<script defer ${attrs}></script>`;
        },
      );

      transformed = transformed.replace(
        /<link\b([^>]*?\brel=["']stylesheet["'][^>]*?)>/gi,
        (_match, attrs: string) => {
          const cleaned = attrs
            .replace(/\bcrossorigin(?:=["'][^"']*["'])?/gi, "")
            .replace(/\s+/g, " ")
            .trim();
          return `<link ${cleaned}>`;
        },
      );

      if (/\btype=["']module["']/i.test(transformed)) {
        throw new Error(
          "[motion-suite-cep-classic-html] Unexpected type=\"module\" remained in generated index.html.",
        );
      }
      if (/\bcrossorigin\b/i.test(transformed)) {
        throw new Error(
          "[motion-suite-cep-classic-html] Unexpected crossorigin attribute remained in generated index.html.",
        );
      }

      return transformed;
    },
  };
}

/**
 * Vite configuration for the Motion Suite CEP 12 panel UI.
 */
export default defineConfig({
  root: "src/ui",
  plugins: [react(), cepClassicHtmlPlugin()],
  base: "./",
  build: {
    target: "chrome99",
    outDir: "../../dist",
    emptyOutDir: true,
    cssCodeSplit: false,
    modulePreload: false,
    rollupOptions: {
      output: {
        format: "iife",
        name: "MotionSuiteUI",
        inlineDynamicImports: true,
        entryFileNames: "assets/app.js",
        chunkFileNames: "assets/[name].js",
        assetFileNames: "assets/[name].[ext]",
      },
    },
  },
});
