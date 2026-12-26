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
const CITY_SEED = 0x41504f34; // "APO4" fixed seed for deterministic city layout

type DistrictKind = "residential" | "commercial" | "industrial" | "natural";

const CORE_WIDTH = MAP_ROWS[0].length;
const CORE_HEIGHT = MAP_ROWS.length;
const RIVER_CORE_X = CORE_OFFSET_X + 11; // 51

// Non-uniform avenue coordinates aligned with the historic core exits (x=43,48; y=46,51)
const WEST_AVENUES_X = [4, 11, 19, 27, 35, 43, 48] as const;
const EAST_AVENUES_X = [60, 70, 82, 92] as const;
const AVENUES_Y = [5, 13, 21, 29, 37, 46, 51, 60, 68, 76, 85, 93] as const;

function isAuthoredCell(x: number, y: number): boolean {
  const coreX = x - CORE_OFFSET_X;
  const coreY = y - CORE_OFFSET_Y;
  return coreY >= 0 && coreY < CORE_HEIGHT && coreX >= 0 && coreX < CORE_WIDTH;
}

function hash2D(x: number, y: number, salt = 0): number {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(CITY_SEED ^ salt, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smoothNoise(x: number, y: number, scale: number, salt = 0): number {
  const sx = x / scale;
  const sy = y / scale;
  const ix = Math.floor(sx);
  const iy = Math.floor(sy);
  const fx = sx - ix;
  const fy = sy - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const n00 = hash2D(ix, iy, salt);
  const n10 = hash2D(ix + 1, iy, salt);
  const n01 = hash2D(ix, iy + 1, salt);
  const n11 = hash2D(ix + 1, iy + 1, salt);
  const nx0 = n00 + (n10 - n00) * ux;
  const nx1 = n01 + (n11 - n01) * ux;
  return nx0 + (nx1 - nx0) * uy;
}

function fbm(x: number, y: number, salt = 0): number {
  return (
    smoothNoise(x, y, 22, salt) * 0.55 +
    smoothNoise(x, y, 11, salt + 17) * 0.3 +
    smoothNoise(x, y, 5, salt + 41) * 0.15
  );
}

function riverCenterX(y: number): number {
  if (y >= CORE_OFFSET_Y && y < CORE_OFFSET_Y + CORE_HEIGHT) return RIVER_CORE_X;
  const dist = y < CORE_OFFSET_Y ? CORE_OFFSET_Y - y : y - (CORE_OFFSET_Y + CORE_HEIGHT - 1);
  const blend = Math.min(1, dist / 6);
  const wave = Math.sin(y * 0.11 + 0.4) * 3.2 + Math.sin(y * 0.045 - 0.8) * 4.2;
  return Math.round(RIVER_CORE_X + wave * blend);
}

function isRiverCell(x: number, y: number): boolean {
  if (isAuthoredCell(x, y)) return MAP_ROWS[y - CORE_OFFSET_Y][x - CORE_OFFSET_X] === "~";
  const cx = riverCenterX(y);
  if (x === cx) return true;
  // Slightly wider channel in a few organic bends well away from the core.
  const dist = y < CORE_OFFSET_Y ? CORE_OFFSET_Y - y : y - (CORE_OFFSET_Y + CORE_HEIGHT - 1);
  if (dist > 4 && Math.abs(x - cx) === 1) {
    return smoothNoise(x, y, 8, 99) > 0.62 && (x > cx ? hash2D(0, y, 101) > 0.35 : hash2D(1, y, 101) > 0.35);
  }
  return false;
}

function districtAt(x: number, y: number): DistrictKind {
  const cx = riverCenterX(y);
  const dxCore = x - (CORE_OFFSET_X + CORE_WIDTH / 2);
  const dyCore = y - (CORE_OFFSET_Y + CORE_HEIGHT / 2);
  const distCore = Math.hypot(dxCore, dyCore);
  const edgeDist = Math.min(x, y, CITY_SIZE - 1 - x, CITY_SIZE - 1 - y);
  const natureScore = fbm(x, y, 111) + (x > cx ? 0.24 : -0.04) + (edgeDist < 10 ? 0.28 : 0) - (distCore < 22 ? 0.2 : 0);
  const industrialScore = fbm(x, y, 223) + (x < cx - 8 && distCore > 18 ? 0.14 : -0.08);
  const urbanScore = fbm(x, y, 337);

  if (natureScore > 0.64) return "natural";
  if (industrialScore > 0.57) return "industrial";
  if (distCore < 26 && urbanScore > 0.52) return "commercial";
  return "residential";
}

function buildCityCodes(): string[][] {
  const codes: string[][] = Array.from({ length: CITY_SIZE }, () => Array<string>(CITY_SIZE).fill("."));

  // 1. Base districts + terrain + river + exact historic core.
  for (let y = 0; y < CITY_SIZE; y++) {
    for (let x = 0; x < CITY_SIZE; x++) {
      if (isAuthoredCell(x, y)) {
        codes[y][x] = MAP_ROWS[y - CORE_OFFSET_Y][x - CORE_OFFSET_X];
        continue;
      }
      if (isRiverCell(x, y)) {
        codes[y][x] = "~";
        continue;
      }

      const district = districtAt(x, y);
      const elevation = fbm(x, y, 509);
      const moisture = fbm(x, y, 617);
      const r = hash2D(x, y, 733);

      if (district === "natural") {
        if (elevation > 0.72) codes[y][x] = "M";
        else if (elevation > 0.6) codes[y][x] = "h";
        else if (moisture > 0.45) codes[y][x] = r < 0.75 ? "f" : ".";
        else codes[y][x] = r < 0.6 ? "." : r < 0.85 ? "f" : "a";
      } else if (district === "industrial") {
        if (r < 0.22) codes[y][x] = "w";
        else if (r < 0.3) codes[y][x] = "s";
        else if (r < 0.36) codes[y][x] = "f";
        else if (r < 0.42) codes[y][x] = "h";
        else codes[y][x] = ".";
      } else if (district === "commercial") {
        if (r < 0.32) codes[y][x] = "s";
        else if (r < 0.56) codes[y][x] = "a";
        else if (r < 0.66) codes[y][x] = "w";
        else if (r < 0.74) codes[y][x] = "f";
        else codes[y][x] = ".";
      } else {
        // residential
        if (r < 0.38) codes[y][x] = "a";
        else if (r < 0.52) codes[y][x] = "s";
        else if (r < 0.59) codes[y][x] = "w";
        else if (r < 0.72) codes[y][x] = "f";
        else if (r < 0.76) codes[y][x] = "h";
        else codes[y][x] = ".";
      }
    }
  }

  // 2. Continuous organic road network (no uniform 10x10 checkerboard).
  const canPlaceRoad = (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < CITY_SIZE && y < CITY_SIZE && !isAuthoredCell(x, y) && codes[y][x] !== "~";

  const drawSegment = (x0: number, y0: number, x1: number, y1: number, allowMountains = false): void => {
    const dx = Math.sign(x1 - x0);
    const dy = Math.sign(y1 - y0);
    let x = x0;
    let y = y0;
    while (true) {
      if (canPlaceRoad(x, y) && (allowMountains || codes[y][x] !== "M")) {
        codes[y][x] = "=";
      }
      if (x === x1 && y === y1) break;
      x += dx;
      y += dy;
    }
  };

  const segmentActive = (x0: number, y0: number, x1: number, y1: number, isMain: boolean): boolean => {
    if (isMain) return true;
    const mx = Math.floor((x0 + x1) / 2);
    const my = Math.floor((y0 + y1) / 2);
    const district = districtAt(mx, my);
    const roll = hash2D(mx, my, 907);
    if (district === "commercial") return roll < 0.9;
    if (district === "residential") return roll < 0.8;
    if (district === "industrial") return roll < 0.65;
    return roll < 0.3;
  };

  // Horizontal avenues (stopping cleanly at the river bank outside the historic core).
  const mainYs = new Set<number>([21, 37, 46, 51, 60, 76]);
  for (const y of AVENUES_Y) {
    const isCoreY = y === 46 || y === 51;
    const isMain = mainYs.has(y);
    // West side
    const westNodes = [0, ...WEST_AVENUES_X];
    for (let i = 0; i < westNodes.length - 1; i++) {
      if (segmentActive(westNodes[i], y, westNodes[i + 1], y, isMain && (isCoreY || i >= 1))) {
        drawSegment(westNodes[i], y, westNodes[i + 1], y, isCoreY);
      }
    }
    // Bridge the last western avenue node up to the river edge (or core edge).
    const westEnd = riverCenterX(y) - 1;
    if (segmentActive(WEST_AVENUES_X[WEST_AVENUES_X.length - 1], y, westEnd, y, isCoreY || isMain)) {
      drawSegment(WEST_AVENUES_X[WEST_AVENUES_X.length - 1], y, westEnd, y, isCoreY);
    }

    // East side (starts from river bank or east edge of core).
    const eastStart = y >= CORE_OFFSET_Y && y < CORE_OFFSET_Y + CORE_HEIGHT ? CORE_OFFSET_X + CORE_WIDTH : riverCenterX(y) + 1;
    const eastNodes = [eastStart, ...EAST_AVENUES_X, CITY_SIZE - 1];
    for (let i = 0; i < eastNodes.length - 1; i++) {
      if (segmentActive(eastNodes[i], y, eastNodes[i + 1], y, y === 46 && i < 3)) {
        drawSegment(eastNodes[i], y, eastNodes[i + 1], y, y === 46);
      }
    }
  }

  // Vertical avenues on West side (x=43 and x=48 continue directly north/south from core).
  const mainWestXs = new Set<number>([19, 35, 43, 48]);
  for (const x of WEST_AVENUES_X) {
    const isCoreX = x === 43 || x === 48;
    const isMain = mainWestXs.has(x);
    const nodes = [0, ...AVENUES_Y, CITY_SIZE - 1];
    for (let i = 0; i < nodes.length - 1; i++) {
      if (segmentActive(x, nodes[i], x, nodes[i + 1], isMain && (isCoreX || (i >= 1 && i < nodes.length - 2)))) {
        drawSegment(x, nodes[i], x, nodes[i + 1], isCoreX);
      }
    }
  }

  // Vertical avenues on East side (sparser, following the drier/flatter corridors).
  for (const x of EAST_AVENUES_X) {
    const isMain = x === 60 || x === 70;
    const nodes = [0, ...AVENUES_Y, CITY_SIZE - 1];
    for (let i = 0; i < nodes.length - 1; i++) {
      if (segmentActive(x, nodes[i], x, nodes[i + 1], isMain && i >= 2 && i <= 8)) {
        drawSegment(x, nodes[i], x, nodes[i + 1], false);
      }
    }
  }

  // 3. Place 2x2 buildings strictly off roads, rivers, bridges, and the historic core.
  const canPlace2x2 = (x: number, y: number): boolean => {
    if (x < 0 || y < 0 || x + 1 >= CITY_SIZE || y + 1 >= CITY_SIZE) return false;
    for (let dy = 0; dy < 2; dy++) {
      for (let dx = 0; dx < 2; dx++) {
        const cx = x + dx;
        const cy = y + dy;
        if (isAuthoredCell(cx, cy)) return false;
        const code = codes[cy][cx];
        if (code === "=" || code === "~" || code === "B" || code === "A" || code === "W" || code === "I" || code === "x") {
          return false;
        }
      }
    }
    return true;
  };

  for (let y = 1; y < CITY_SIZE - 2; y++) {
    for (let x = 1; x < CITY_SIZE - 2; x++) {
      if (!canPlace2x2(x, y)) continue;
      const district = districtAt(x, y);
      const roll = hash2D(x, y, 1217);
      let building: string | null = null;

      if (district === "industrial") {
        if (roll < 0.085) building = "I";
        else if (roll < 0.17) building = "W";
      } else if (district === "commercial") {
        if (roll < 0.11) building = "A";
        else if (roll < 0.145) building = "W";
      } else if (district === "residential") {
        if (roll < 0.06) building = "A";
      } else {
        // natural: occasional isolated warehouse/lumber yard
        if (roll < 0.008 && codes[y][x] !== "M" && codes[y][x] !== "h") building = "W";
      }

      if (!building) continue;
      codes[y][x] = building;
      codes[y][x + 1] = "x";
      codes[y + 1][x] = "x";
      codes[y + 1][x + 1] = "x";
    }
  }

  return codes;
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
  const codes = buildCityCodes();
  const level = createGrid("surface-ground", "Centre-ville", width, height, (x, y) => {
    const type = typeFor(codes[y][x]);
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
      const code = codes[y][x];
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
          const partCode = codes[y + dy]?.[x + dx];
          const authored = isAuthoredCell(x + dx, y + dy);
          if (!part || part.entityId || (authored && (dx !== 0 || dy !== 0) && partCode !== "x") ||
              (!authored && (part.terrain === "water" || part.terrain === "road" || part.terrain === "bridge" || (part.terrain === "empty" && partCode !== "x")))) {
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
