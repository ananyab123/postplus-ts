import { defineConfig } from "vite";
import { viteSingleFile } from "vite-plugin-singlefile";

// base "./" lets the built site work from any sub-path (GitHub Pages project sites).
// viteSingleFile inlines JS, CSS and fonts into one index.html, which is easy to host anywhere.
export default defineConfig({
  base: "./",
  plugins: [viteSingleFile()],
  build: { target: "es2022" },
  test: { environment: "node" },
});
