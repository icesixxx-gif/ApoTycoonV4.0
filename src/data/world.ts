import type { Cell, CityEntityState, CityEntityType, Space } from "../core/types";
import { createGrid } from "../world/Grid";

/** The original playable block is kept as the historic centre of a larger city. */
const MAP_ROWS = [
  "FFf..ff..fF~MMMhM",
  "Ff.=..f.=.f~hMhhM",
  "fAx=Hxsa=sa~.h..h",
  "hxx=xxaf=aw~..f..",
  "===========B===.f",
  ".as=saaw=Wx~.FFf.",
  ".wa=a@sa=xx~.FFFf",
  "fWx=waPx=as~.f.hh",
  "fxx=saxx=wa~..hhM",
  "===========B..hMM",
  ".as=CxIx=Ax~.f.hM",
  ".wa=xxxx=xx~ff..h",
  "fsa=fwsa=wa~..Ff.",
  "Ffh=..f.=hf~.fFFf",
  "FFf..fFF.fF~fFFFF"
];

const ENTITY_INFO: Partial<Record<CityEntityType, { label: string; description: string }>> = {
  bunker: { label: "Bunker 7", description: "Le point de ralliement de l’expédition. L’énergie se régénère lentement au fil du temps." },
  road: { label: "Rue en ruine", description: "Un axe de circulation à dégager puis à remettre en état par étapes." },
  house: { label: "Maison", description: "Une maison de quartier. Les décombres peuvent être triés ou le lieu remis en état." },
  shop: { label: "Commerce", description: "Un commerce de proximité, à fouiller ou à rouvrir." },
  workshop: { label: "Atelier", description: "Un atelier où subsistent des pièces et des outils." },
  apartment: { label: "Immeuble résidentiel", description: "Un bâtiment de plusieurs logements, riche en matériaux mais lourd à restaurer." },
  warehouse: { label: "Entrepôt", description: "Un grand volume de stockage encombré de gravats et de palettes." },
  factory: { label: "Usine", description: "Une usine de quartier. Ses machines pourraient reprendre du service." },
  police: { label: "Commissariat", description: "Un lieu clé à explorer dans une prochaine étape de la démo." },
  hospital: { label: "Hôpital", description: "Un lieu clé à explorer dans une prochaine étape de la démo." },
  mall: { label: "Centre commercial", description: "Un lieu clé à explorer dans une prochaine étape de la démo." },
  prairie: { label: "Terrain dégagé", description: "Un terrain qui pourra accueillir une petite production de vivres." },
  forest: { label: "Forêt", description: "Une réserve de bois et de matériaux récupérables." },
  hills: { label: "Collines", description: "Un relief exploitable pour obtenir des matériaux minéraux." },
  mountain: { label: "Relief escarpé", description: "Un terrain difficile, riche en matériaux." },
  bridge: { label: "Passage effondré", description: "Réparer ce passage ouvre une voie vers l’autre rive." }
};

function typeFor(code: string): CityEntityType | "water" | "empty" {
  switch (code) {
    case "@": return "bunker";
    case "=": return "road";
    case "a": return "house";
    case "s": return "shop";
    case "w": return "workshop";
    case "A": return "apartment";
    case "W": return "warehouse";
    case "I": return "factory";
    case "P": return "police";
    case "H": return "hospital";
    case "C": return "mall";
    case "B": return "bridge";
    case "~": return "water";
    case ".": return "prairie";
    case "f": case "F": return "forest";
    case "h": return "hills";
    case "M": return "mountain";
    default: return "empty";
  }
}

const LARGE_TYPES = new Set<CityEntityType>(["apartment", "warehouse", "factory", "police", "hospital", "mall"]);
const idAt = (type: CityEntityType, x: number, y: number) => `${type}-${x}-${y}`;

const CITY_SIZE = 100;
const CORE_OFFSET_X = 40;
const CORE_OFFSET_Y = 42;

function isAuthoredCell(x: number, y: number): boolean {
  const coreX = x - CORE_OFFSET_X;
  const coreY = y - CORE_OFFSET_Y;
  return coreY >= 0 && coreY < MAP_ROWS.length && coreX >= 0 && coreX < MAP_ROWS[0].length;
}

function generatedCode(x: number, y: number): string {
  const coreX = x - CORE_OFFSET_X;
  const coreY = y - CORE_OFFSET_Y;
  if (coreY >= 0 && coreY < MAP_ROWS.length && coreX >= 0 && coreX < MAP_ROWS[0].length) return MAP_ROWS[coreY][coreX];

  // A deterministic street plan makes the expanded city readable without a second map asset.
  if (x % 10 === 0 || y % 10 === 0) return "=";
  const district = Math.floor(x / 10) + Math.floor(y / 10) * 7;
  const local = (x * 17 + y * 31 + district * 13) % 29;
  if (local === 0 && x < CITY_SIZE - 1 && y < CITY_SIZE - 1) return "A";
  if (local === 1 && x > 0 && y > 0) return "x";
  if (local < 4) return "a";
  if (local < 6) return "s";
  if (local === 6) return "w";
  if (local === 7) return "W";
  if (local === 8) return "f";
  if (local === 9) return "h";
  if (local === 10) return "M";
  return ".";
}

export function getBridgeRoute(entities: Record<string, CityEntityState>, entityId: string): 0 | 1 {
  const bridges = Object.entries(entities)
    .filter(([, entity]) => entity.type === "bridge")
    .sort(([, a], [, b]) => a.y - b.y || a.x - b.x);
  return bridges.findIndex(([id]) => id === entityId) === 0 ? 0 : 1;
}

export function createInitialCity(): { spaces: Record<string, Space>; entities: Record<string, CityEntityState> } {
  const width = CITY_SIZE;
  const height = CITY_SIZE;
  const level = createGrid("surface-ground", "Centre-ville", width, height, (x, y) => {
    const type = typeFor(generatedCode(x, y));
    const base = type === "water" ? "Cours d’eau" : type === "empty" ? "Gravats" : ENTITY_INFO[type]?.label ?? "Quartier";
    const cell: Cell = {
      x, y, terrain: type === "water" ? "water" : type === "empty" ? "empty" : type,
      visibility: "unknown", explored: false, walkable: type !== "water" && type !== "empty", label: base
    };
    return cell;
  });
  const entities: Record<string, CityEntityState> = {};
  let bridgeIndex = 0;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const cell = level.cells[y][x];
      if (cell.entityId) continue;
      const code = generatedCode(x, y);
      const type = typeFor(code);
      if (type === "water" || type === "empty") continue;
      // The x markers in the original map are the other cells of a large building.
      if (code === "x") continue;
      const large = LARGE_TYPES.has(type as CityEntityType);
      const entityType = type as CityEntityType;
      const widthCells = large ? 2 : 1;
      const heightCells = large ? 2 : 1;
      if (large) {
        let fits = true;
        for (let dy = 0; dy < heightCells && fits; dy++) for (let dx = 0; dx < widthCells; dx++) {
          const part = level.cells[y + dy]?.[x + dx];
          const partCode = generatedCode(x + dx, y + dy);
          const authored = isAuthoredCell(x + dx, y + dy);
          if (!part || part.entityId || (authored && (dx !== 0 || dy !== 0) && partCode !== "x") ||
              (!authored && (part.terrain === "water" || (part.terrain === "empty" && partCode !== "x")))) {
            fits = false;
            break;
          }
        }
        if (!fits) {
          cell.terrain = "prairie";
          cell.label = ENTITY_INFO.prairie!.label;
          continue;
        }
      }
      const id = idAt(entityType, x, y);
      const info = ENTITY_INFO[entityType]!;
      const isBridge = entityType === "bridge";
      const label = isBridge ? (bridgeIndex++ === 0 ? "Passage nord" : "Passage sud") : info.label;
      entities[id] = {
        type: entityType, label,
        description: info.description, mode: entityType === "bunker" ? "restored" : "ruined", level: 0,
        x, y, width: widthCells, height: heightCells
      };
      for (let dy = 0; dy < heightCells; dy++) for (let dx = 0; dx < widthCells; dx++) {
        const part = level.cells[y + dy]?.[x + dx];
        if (!part) continue;
        part.entityId = id;
        part.terrain = entityType;
        part.label = label;
        part.walkable = !isBridge;
      }
    }
  }

  const spaces: Record<string, Space> = {
    "surface-01": { id: "surface-01", type: "surface", name: "Centre-ville", levels: [level], connectors: [] }
  };
  const start = level.cells[CORE_OFFSET_Y + 6][CORE_OFFSET_X + 5];
  start.visibility = "revealed";
  start.explored = true;
  for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
    const adjacent = level.cells[CORE_OFFSET_Y + 6 + dy]?.[CORE_OFFSET_X + 5 + dx];
    if (adjacent && adjacent.visibility === "unknown") adjacent.visibility = "adjacent";
  }
  return { spaces, entities };
}
