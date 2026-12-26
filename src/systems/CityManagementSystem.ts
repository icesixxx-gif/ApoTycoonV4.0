import type { CityEntityType, GameState, Resources } from "../core/types";
import { ARCHETYPES } from "../data/archetypes";
import {
  BRIDGE_COST,
  MAX_ENERGY,
  RATION_COST,
  RATION_ENERGY_GAIN,
  RATION_FATIGUE_RECOVERY,
  REFIT,
  type ResourceCost
} from "../data/balance";
import { getBridgeRoute } from "../data/world";
import { CHARACTER_RULES, CharacterSystem } from "./CharacterSystem";

const characterSystem = new CharacterSystem();

type Cost = ResourceCost;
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
    const bounds = this.reveal(state, x, y);
    const isPassable = cell.walkable || (cell.entityId && state.entities[cell.entityId]?.mode === "repaired");
    if (isPassable) state.currentPosition = { ...state.currentPosition, x, y };
    state.explorationCount += 1;
    state.log.unshift(`Lieu découvert${isPassable ? "" : " · passage bloqué"}.`);
    this.revealFrontier(state, bounds.x, bounds.y, bounds.width, bounds.height);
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
    const route = getBridgeRoute(state.entities, id);
    const cost = BRIDGE_COST[route];
    if (!spend(state, cost, 3)) return { ok: false, reason: "insufficient-resources" };
    entity.mode = "repaired"; entity.level = 1;
    const level = this.level(state);
    for (let dy = 0; dy < entity.height; dy++) for (let dx = 0; dx < entity.width; dx++) {
      const cell = level.cells[entity.y + dy]?.[entity.x + dx];
      if (cell) { cell.walkable = true; cell.terrain = "bridge"; cell.label = `${entity.label} réparé`; }
    }
    this.markRestored(state, entity);
    this.revealFrontier(state, entity.x, entity.y, entity.width, entity.height);
    state.log.unshift(`${entity.label} réparé · une voie vers l’autre rive est ouverte.`);
    return { ok: true, message: `${entity.label} réparé. La voie vers l’autre rive est ouverte.` };
  }

  tick(state: GameState, elapsedSeconds: number): void {
    const seconds = Math.max(0, Math.min(5, elapsedSeconds));
    const energyRecovery = 0.7 * characterSystem.energyRegenMultiplier(state.character);
    state.resources.energy = Math.min(MAX_ENERGY, state.resources.energy + energyRecovery * seconds);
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

  takeRation(state: GameState): ActionResult {
    if (state.resources.food < RATION_COST) return { ok: false, reason: "insufficient-resources" };
    if (state.character.fatigue <= 0 && state.resources.energy >= MAX_ENERGY) return { ok: false, reason: "not-available" };
    state.resources.food -= RATION_COST;
    const fatigueBefore = state.character.fatigue;
    state.character.fatigue = Math.max(0, fatigueBefore - RATION_FATIGUE_RECOVERY);
    const recoveredFatigue = Math.round(fatigueBefore - state.character.fatigue);
    const energyBefore = state.resources.energy;
    state.resources.energy = Math.min(MAX_ENERGY, energyBefore + RATION_ENERGY_GAIN);
    const gainedEnergy = Math.round((state.resources.energy - energyBefore) * 10) / 10;
    const message = `Vivres pris (−${RATION_COST} vivres) · fatigue −${recoveredFatigue}, énergie +${gainedEnergy}.`;
    state.log.unshift(message);
    return { ok: true, message };
  }

  carryCapacity(state: GameState): number {
    const baseStrength = ARCHETYPES[state.character.archetypeId].attributes.strength;
    const bonusStrength = state.character.permanentBonuses?.strength ?? 0;
    return 4 + (baseStrength + bonusStrength) * 2;
  }

  inventoryCount(inventory: Record<string, number> | undefined): number {
    return Object.values(inventory ?? {}).reduce((sum, count) => sum + Math.max(0, count), 0);
  }

  depositAllToBunker(state: GameState): ActionResult {
    const inventory = state.character.inventory ?? {};
    const entries = Object.entries(inventory).filter(([, count]) => count > 0);
    if (!entries.length) return { ok: false, reason: "not-available" };
    const stash = state.bunkerStash ??= {};
    let totalMoved = 0;
    for (const [name, count] of entries) {
      stash[name] = (stash[name] ?? 0) + count;
      inventory[name] = 0;
      totalMoved += count;
    }
    const message = `Dépôt au Bunker 7 · ${totalMoved} objet${totalMoved > 1 ? "s" : ""} rangé${totalMoved > 1 ? "s" : ""}.`;
    state.log.unshift(message);
    return { ok: true, message };
  }

  withdrawFromBunker(state: GameState, itemName: string): ActionResult {
    const stash = state.bunkerStash ?? {};
    if ((stash[itemName] ?? 0) <= 0) return { ok: false, reason: "not-available" };
    const inventory = state.character.inventory ??= {};
    if (this.inventoryCount(inventory) >= this.carryCapacity(state)) return { ok: false, reason: "not-available" };
    stash[itemName] -= 1;
    inventory[itemName] = (inventory[itemName] ?? 0) + 1;
    const message = `Retrait du Bunker 7 · ${itemName} repris.`;
    state.log.unshift(message);
    return { ok: true, message };
  }

  private level(state: GameState) { return state.spaces[state.currentPosition.spaceId].levels.find(({ id }) => id === state.currentPosition.levelId)!; }
  private adjacent(ax: number, ay: number, bx: number, by: number): boolean { return Math.abs(ax - bx) + Math.abs(ay - by) === 1; }
  private reveal(state: GameState, x: number, y: number): { x: number; y: number; width: number; height: number } {
    const level = this.level(state); const target = level.cells[y][x];
    if (target.entityId) {
      const entity = state.entities[target.entityId];
      if (entity) {
        for (let dy = 0; dy < entity.height; dy++) for (let dx = 0; dx < entity.width; dx++) {
          const part = level.cells[entity.y + dy]?.[entity.x + dx];
          if (part) { part.visibility = "revealed"; part.explored = true; }
        }
        return { x: entity.x, y: entity.y, width: entity.width, height: entity.height };
      }
    }
    target.visibility = "revealed"; target.explored = true;
    return { x, y, width: 1, height: 1 };
  }
  private markRestored(state: GameState, entity: GameState["entities"][string]): void {
    const level = this.level(state);
    for (let dy = 0; dy < entity.height; dy++) for (let dx = 0; dx < entity.width; dx++) {
      const cell = level.cells[entity.y + dy]?.[entity.x + dx];
      if (cell) cell.visibility = "restored";
    }
  }
  private revealFrontier(state: GameState, startX: number, startY: number, width = 1, height = 1): void {
    const level = this.level(state);
    for (let y = startY; y < startY + height; y++) {
      for (let x = startX; x < startX + width; x++) {
        const cell = level.cells[y]?.[x];
        if (!cell || (cell.visibility !== "revealed" && cell.visibility !== "restored") || !cell.walkable) continue;
        for (const [dx, dy] of [[0, -1], [1, 0], [0, 1], [-1, 0]]) {
          const neighbor = level.cells[cell.y + dy]?.[cell.x + dx];
          if (neighbor?.visibility === "unknown") neighbor.visibility = "adjacent";
        }
      }
    }
  }
}