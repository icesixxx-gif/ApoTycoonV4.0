import fs from "node:fs";
import path from "node:path";

const root = process.cwd();
const assetsDir = path.join(root, "public", "assets", "apotycoon");
const manifestPath = path.join(assetsDir, "manifest.json");

if (!fs.existsSync(manifestPath)) {
  console.error(`Manifest introuvable : ${manifestPath}`);
  process.exit(1);
}

const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const entries = Array.isArray(manifest) ? manifest : (manifest.assets ?? manifest.items ?? []);
let missing = 0;

for (const entry of entries) {
  const file = entry?.file;
  if (!file) continue;
  const targetPath = entry.source
    ? path.resolve(root, entry.source)
    : path.join(assetsDir, file);

  if (!fs.existsSync(targetPath)) {
    console.error(`[MANQUANT] ${entry.source ?? file} (id: ${entry.id ?? entry.category ?? "?"})`);
    missing++;
  }
}

if (missing > 0) {
  console.error(`Échec : ${missing} fichier(s) manquant(s).`);
  process.exit(1);
}

console.log(`OK : ${entries.length} entrée(s) vérifiée(s), aucun fichier manquant.`);