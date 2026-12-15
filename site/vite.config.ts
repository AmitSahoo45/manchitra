/// <reference types="vitest/config" />
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// Relative base: the built page works at the site root or under any folder.
export default defineConfig({
  base: "./",
  plugins: [react()],
  test: {
    environment: "node",
    include: ["src/**/*.test.ts"],
    // Keep the text of stylesheets that tests read with ?raw; other CSS imports stay empty.
    css: { include: [/\.css\?raw$/] },
  },
});
