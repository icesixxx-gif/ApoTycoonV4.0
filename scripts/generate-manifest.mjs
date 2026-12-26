import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const runtimeDir = path.join(root, "public", "assets", "apotycoon");
const generatedDir = path.join(root, "assets", "generated");
const manifestPath = path.join(runtimeDir, "manifest.json");

// Crée public/assets/apotycoon/ si absent
fs.mkdirSync(runtimeDir, { recursive: true });

// 1. Si des tuiles PNG existent déjà dans public/assets/apotycoon/, on les indexe en priorité
const runtimeFiles = fs
  .readdirSync(runtimeDir)
  .filter((f) => f.toLowerCase().endsWith(".png"))
  .sort();

const assets = [];

if (runtimeFiles.length > 0) {
  for (const file of runtimeFiles) {
    // Extrait la famille depuis "<family>-<row>-<col>.png"
    const match = file.match(/^(.*?)-\d+-\d+\.png$/i);
    const category = match ? match[1] : path.basename(file, ".png");
    assets.push({ file, category });
  }
} else if (fs.existsSync(generatedDir)) {
  // 2. Sinon, on indexe les planches sources depuis assets/generated/<category>/<file>.png
  const categories = fs
    .readdirSync(generatedDir, { withFileTypes: true })
    .filter((d) => d.isDirectory())
    .map((d) => d.name)
    .sort();

  for (const category of categories) {
    const catDir = path.join(generatedDir, category);
    const files = fs
      .readdirSync(catDir)
      .filter((f) => f.toLowerCase().endsWith(".png"))
      .sort();
    for (const file of files) {
      assets.push({
        file,
        category,
        source: `assets/generated/${category}/${file}`
      });
    }
  }
}

const manifest = {
  generatedAt: new Date().toISOString(),
  count: assets.length,
  assets
};

fs.writeFileSync(manifestPath, JSON.stringify(manifest, null, 2), "utf-8");
console.log(`manifest.json créé : ${manifestPath} (${assets.length} entrée(s))`);