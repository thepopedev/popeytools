import { defineConfig } from "vitest/config";

export default defineConfig({
  root: ".",
  test: {
    include: ["test/**/*.{test,spec}.{ts,tsx,js,mjs}"],
  },
});
