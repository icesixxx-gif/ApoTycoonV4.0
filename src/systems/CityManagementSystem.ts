import type { CityEntityType, GameState, Resources } from "../core/types";
import { CHARACTER_RULES, CharacterSystem } from "./CharacterSystem";

const characterSystem = new CharacterSystem();

type Cost = Partial<Resources>;
type ActionResult = { ok: true; message: string } | { ok: false; reason: "not-adjacent" | "not-available" | "insufficient-resources" };

const EXPLORE_COST: Partial<Record<CityEntityType | "water", number>> = {
  road: 1, prairie: 1, forest: 2, hills: 2, mountain: 4,
  house: 2, shop: 2, workshop: 2, apartment: 3, warehouse: 3, factory: 3,
  police: 3, hospital: 3, mall: 3, bridge: 2, water: 1
};
const RECYCLE_COST: Partial<Record<CityEntityType, number>> = {
  house: 2, shop: 2, workshop: 2, apartment: 4, warehouse: 4, factory: 4
};
const RECYCLE_GAIN: Partial<Record<CityEntityType, Cost>> = {
  house: { scrap: 8, wood: 2 }, shop: { scrap: 5, credits: 3 },
  workshop: { scrap: 11, steel: 1 }, apartment: { scrap: 20, wood: 4, credits: 2 },
  warehouse: { scrap: 28, steel: 4 }, factory: { scrap: 24, steel: 7, technology: 1 }
};
const REFIT: Partial<Record<CityEntityType, { cost: Cost; energy: number; production: Cost }>> = {
  house: { cost: { scrap: 12, wood: 2 }, energy: 2, production: { food: 0.1 } },
  shop: { cost: { scrap: 14, credits: 4 }, energy: 2, production: { credits: 0.08 } },
  workshop: { cost: { scrap: 16, wood: 3 }, energy: 2, production: { scrap: 0.2 } },
  apartment: { cost: { scrap: 45, wood: 8, steel: 6 }, energy: 3, production: { food: 0.22, credits: 0.05 } },
  warehouse: { cost: { scrap: 50, wood: 8, stone: 6 }, energy: 3, production: { scrap: 0.5 } },
  factory: { cost: { scrap: 60, steel: 10, credits: 10 }, energy: 4, production: { steel: 0.28, technology: 0.05 } },
  police: { cost: { scrap: 24, wood: 4, steel: 4 }, energy: 3, production: { scrap: 0.15 } },
  hospital: { cost: { scrap: 28, wood: 6, steel: 4 }, energy: 3, production: { food: 0.12 } },
  mall: { cost: { scrap: 38, steel: 8, credits: 8 }, energy: 4, production: { credits: 0.2 } }
};
const ROAD_COSTS: { cost: Cost; energy: number }[] = [
  { cost: { scrap: 5 }, energy: 1 },
  { cost: { scrap: 12, stone: 4 }, energy: 1 },
  { cost: { scrap: 26, steel: 6, credits: 6 }, energy: 2 }
];
const ROAD_OUTPUT: Cost[] = [{ scrap: 0.04 }, { scrap: 0.09, credits: 0.01 }, { scrap: 0.18, credits: 0.03 }];
const FIELD_COSTS: Partial<Record<CityEntityType, { costs: Cost[]; energy: number[]; output: Cost[] }>> = {
  prairie: { costs: [{ scrap: 8 }, { scrap: 20, wood: 6 }, { scrap: 40, stone: 8, steel: 4 }], energy: [1, 2, 2], output: [{ food: 0.15 }, { food: 0.35 }, { food: 0.7 }] },
  forest: { costs: [{ scrap: 10 }, { scrap: 24, stone: 5 }, { scrap: 48, steel: 6 }], energy: [1, 2, 2], output: [{ wood: 0.2 }, { wood: 0.45 }, { wood: 0.9 }] },
  hills: { costs: [{ scrap: 12, wood: 4 }, { scrap: 28, wood: 8 }, { scrap: 52, steel: 6 }], energy: [1, 2, 2], output: [{ stone: 0.2 }, { stone: 0.45 }, { stone: 0.9 }] },
  mountain: { costs: [{ scrap: 20, wood: 6 }, { scrap: 40, stone: 8 }, { scrap: 70, technology: 2 }], energy: [2, 3, 3], output: [{ steel: 0.15 }, { steel: 0.35 }, { steel: 0.7 }] }
};
const BRIDGE_COST: Cost[] = [
  { scrap: 50, wood: 20, steel: 10, credits: 20 },
  { scrap: 70, wood: 30, steel: 15, credits: 10 }
];

const canPay = (state: GameState, cost: Cost, energy: number): boolean => {
  if (state.resources.energy < energy) return false;
  return Object.entries(cost).every(([key, amount]) => state.resources[key as keyof Resources] >= amount!);
};
const spend = (state: GameState, cost: Cost, energy: number): boolean => {
  if (!canPay(state, cost, energy)) return false;
  state.resources.energy -= energy;
  if (energy > 0) characterSystem.addFatigue(state.character, energy * CHARACTER_RULES.fatiguePerEnergySpent);
  for (const [key, amount] of Object.entries(cost)) state.resources[key as keyof Resources] -= amount!;
  return true;
};
const add = (state: GameState, gain: Cost): void => {
  for (const [key, amount] of Object.entries(gain)) state.resources[key as keyof Resources] += amount!;
};

export class CityManagementSystem {
  explore(state: GameState, x: number, y: number): ActionResult {
    const level = this.level(state);
    const cell = level.cells[y]?.[x];
    if (!cell || cell.visibility !== "adjacent" || !this.adjacent(state.currentPosition.x, state.currentPosition.y, x, y)) return { ok: false, reason: "not-adjacent" };
    const cost = EXPLORE_COST[cell.terrain as CityEntityType | "water"] ?? 2;
    if (!spend(state, {}, cost)) return { ok: false, reason: "insufficient-resources" };
    this.reveal(state, x, y);
    const isPassable = cell.walkable || (cell.entityId && state.entities[cell.entityId]?.mode === "repaired");
    if (isPassable) state.currentPosition = { ...state.currentPosition, x, y };
    state.explorationCount += 1;
    state.log.unshift(`Lieu découvert${isPassable ? "" : " · passage bloqué"}.`);
    this.revealFrontier(state);
    return { ok: true, message: isPassable ? "Case découverte." : "Lieu découvert, mais la voie reste bloquée." };
  }

  move(state: GameState, x: number, y: number): ActionResult {
    const level = this.level(state);
    const cell = level.cells[y]?.[x];
    if (!cell || !this.adjacent(state.currentPosition.x, state.currentPosition.y, x, y)) return { ok: false, reason: "not-adjacent" };
    const bridgeOpen = cell.entityId && state.entities[cell.entityId]?.mode === "repaired";
    if ((cell.visibility !== "revealed" && cell.visibility !== "restored") || (!cell.walkable && !bridgeOpen)) return { ok: false, reason: "not-available" };
    state.currentPosition = { ...state.currentPosition, x, y };
    return { ok: true, message: "Déplacement effectué." };
  }

  recycle(state: GameState, id: string): ActionResult {
    const entity = state.entities[id];
    const energy = entity && RECYCLE_COST[entity.type];
    const gain = entity && RECYCLE_GAIN[entity.type];
    if (!entity || !energy || entity.mode !== "ruined" || !gain) return { ok: false, reason: "not-available" };
    if (!spend(state, {}, energy)) return { ok: false, reason: "insufficient-resources" };
    entity.mode = "recycled";
    add(state, gain);
    state.log.unshift(`${entity.label} trié · matériaux récupérés.`);
    return { ok: true, message: "Ruines triées. Les matériaux sont récupérés." };
  }

  restore(state: GameState, id: string): ActionResult {
    const entity = state.entities[id];
    const plan = entity && REFIT[entity.type];
    if (!entity || !plan || entity.mode !== "ruined") return { ok: false, reason: "not-available" };
    if (!spend(state, plan.cost, plan.energy)) return { ok: false, reason: "insufficient-resources" };
    entity.mode = "restored"; entity.level = 1;
    this.markRestored(state, entity);
    state.log.unshift(`${entity.label} remis en service.`);
    return { ok: true, message: `${entity.label} remis en service. Sa production démarre.` };
  }

  improve(state: GameState, id: string): ActionResult {
    const entity = state.entities[id];
    if (!entity || (entity.mode !== "restored" && entity.mode !== "ruined") || entity.level >= 3) return { ok: false, reason: "not-available" };
    let cost: Cost; let energy: number; let output: Cost;
    if (entity.type === "road") {
      const step = ROAD_COSTS[entity.level]; if (!step) return { ok: false, reason: "not-available" };
      ({ cost, energy } = step); output = ROAD_OUTPUT[entity.level];
    } else {
      const field = FIELD_COSTS[entity.type]; if (!field) return { ok: false, reason: "not-available" };
      cost = field.costs[entity.level]; energy = field.energy[entity.level]; output = field.output[entity.level];
    }
    if (!cost || !output) return { ok: false, reason: "not-available" };
    if (!spend(state, cost, energy)) return { ok: false, reason: "insufficient-resources" };
    entity.level += 1;
    entity.mode = "restored";
    this.markRestored(state, entity);
    state.log.unshift(`${entity.label} amélioré · niveau ${entity.level}.`);
    return { ok: true, message: `${entity.label} amélioré au niveau ${entity.level}.` };
  }

  repairBridge(state: GameState, id: string): ActionResult {
    const entity = state.entities[id];
    if (!entity || entity.type !== "bridge" || entity.mode === "repaired") return { ok: false, reason: "not-available" };
    const route = entity.y < 50 ? 0 : 1;
    const cost = BRIDGE_COST[route];
    if (!spend(state, cost, 3)) return { ok: false, reason: "insufficient-resources" };
    entity.mode = "repaired"; entity.level = 1;
    const level = this.level(state);
    for (let dy = 0; dy < entity.height; dy++) for (let dx = 0; dx < entity.width; dx++) {
      const cell = level.cells[entity.y + dy]?.[entity.x + dx];
      if (cell) { cell.walkable = true; cell.terrain = "road"; cell.label = `${entity.label} réparé`; }
    }
    this.markRestored(state, entity);
    this.revealFrontier(state);
    state.log.unshift(`${entity.label} réparé · une voie vers l’autre rive est ouverte.`);
    return { ok: true, message: `${entity.label} réparé. La voie vers l’autre rive est ouverte.` };
  }

  tick(state: GameState, elapsedSeconds: number): void {
    const seconds = Math.max(0, Math.min(5, elapsedSeconds));
    const energyRecovery = 0.7 * characterSystem.energyRegenMultiplier(state.character);
    state.resources.energy = Math.min(40, state.resources.energy + energyRecovery * seconds);
    const production = this.production(state);
    for (const [key, amount] of Object.entries(production)) state.resources[key as keyof Resources] += amount! * seconds;
  }

  production(state: GameState): Cost {
    const result: Cost = {};
    for (const entity of Object.values(state.entities)) {
      let output: Cost | undefined;
      if (entity.mode === "restored") {
        output = entity.type === "road" ? ROAD_OUTPUT[entity.level - 1] :
          FIELD_COSTS[entity.type]?.output[entity.level - 1] ?? REFIT[entity.type]?.production;
      }
      if (!output) continue;
      for (const [key, amount] of Object.entries(output)) result[key as keyof Resources] = (result[key as keyof Resources] ?? 0) + amount!;
    }
    return result;
  }

  exploreCost(state: GameState, x: number, y: number): number {
    const cell = this.level(state).cells[y]?.[x];
    return EXPLORE_COST[cell?.terrain as CityEntityType | "water"] ?? 2;
  }

  private level(state: GameState) { return state.spaces[state.currentPosition.spaceId].levels.find(({ id }) => id === state.currentPosition.levelId)!; }
  private adjacent(ax: number, ay: number, bx: number, by: number): boolean { return Math.abs(ax - bx) + Math.abs(ay - by) === 1; }
  private reveal(state: GameState, x: number, y: number): void {
    const level = this.level(state); const target = level.cells[y][x];
    if (target.entityId) {
      const entity = state.entities[target.entityId];
      if (entity) for (let dy = 0; dy < entity.height; dy++) for (let dx = 0; dx < entity.width; dx++) {
        const part = level.cells[entity.y + dy]?.[entity.x + dx];
        if (part) { part.visibility = "revealed"; part.explored = true; }
      }
    } else { target.visibility = "revealed"; target.explored = true; }
  }
  private markRestored(state: GameState, entity: GameState["entities"][string]): void {
    const level = this.level(state);
    for (let dy = 0; dy < entity.height; dy++) for (let dx = 0; dx < entity.width; dx++) {
      const cell = level.cells[entity.y + dy]?.[entity.x + dx];
      if (cell) cell.visibility = "restored";
    }
  }
  private revealFrontier(state: GameState): void {
    const level = this.level(state);
    for (const row of level.cells) for (const cell of row) {
      if ((cell.visibility !== "revealed" && cell.visibility !== "restored") || !cell.walkable) continue;
      for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
        const neighbor = level.cells[cell.y + dy]?.[cell.x + dx];
        if (neighbor?.visibility === "unknown") neighbor.visibility = "adjacent";
      }
    }
  }
}
