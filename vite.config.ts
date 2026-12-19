import { defineConfig } from "vite";
export default defineConfig({
  base: "./",
  publicDir: "assets",
  build: {
    rollupOptions: {
      input: {
        prototype: "index.html",
        cityDemo: "apo.html",
        assetEditor: "asset-editor.html"
      }
    }
  }
});
