import type { GameState } from "./types";
import { createInitialCity } from "../data/world";

const DB_NAME = "apotycoon-city-demo";
const STORE = "saves";
const SAVE_KEY = "slot-1";
const MAX_LOG_ENTRIES = 200;

function isPosition(value: unknown): value is GameState["currentPosition"] {
  if (!value || typeof value !== "object") return false;
  const position = value as Record<string, unknown>;
  return typeof position.worldId === "string" && typeof position.spaceId === "string" &&
    typeof position.levelId === "string" && Number.isInteger(position.x) && Number.isInteger(position.y);
}

const RESOURCE_KEYS: (keyof GameState["resources"])[] = [
  "energy", "scrap", "credits", "wood", "stone", "steel", "food", "technology", "copper"
];

function hasValidCore(value: unknown): value is Record<string, unknown> & Pick<GameState, "currentPosition" | "resources" | "spaces" | "entities" | "log" | "explorationCount" | "worldId"> {
  if (!value || typeof value !== "object") return false;
  const state = value as Record<string, unknown>;
  const position = state.currentPosition;
  if (!isPosition(position) ||
      !state.resources || !state.spaces || !Array.isArray(state.log) ||
      !state.entities || !Number.isInteger(state.explorationCount) || !state.log.every(line => typeof line === "string") ||
      typeof state.worldId !== "string" || state.worldId !== position.worldId) return false;
  const resources = state.resources as Record<string, unknown>;
  if (!RESOURCE_KEYS.every(key => typeof resources[key] === "number" && Number.isFinite(resources[key]) && (resources[key] as number) >= 0)) return false;
  const spaces = state.spaces as GameState["spaces"];
  const space = spaces[position.spaceId];
  if (!space || !Array.isArray(space.levels)) return false;
  return space.levels.some((level) => {
    if (!level || typeof level !== "object" || !Array.isArray(level.cells) ||
        !Number.isInteger(level.width) || !Number.isInteger(level.height)) return false;
    const row = level.cells[position.y];
    return level.id === position.levelId && position.y >= 0 &&
      position.y < level.height && position.x >= 0 &&
      position.x < level.width && Array.isArray(row) && Boolean(row[position.x]);
  });
}

function isValidInteriorProgress(value: unknown): value is GameState["interiorProgress"] {
  if (value === undefined) return true;
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  return Object.values(value as Record<string, unknown>).every(progress => {
    if (!progress || typeof progress !== "object" || Array.isArray(progress)) return false;
    const item = progress as Record<string, unknown>;
    if (!Array.isArray(item.visitedRoomIds) || !item.visitedRoomIds.every(id => typeof id === "string")) return false;
    if (item.searchedRoomIds !== undefined && (!Array.isArray(item.searchedRoomIds) || !item.searchedRoomIds.every(id => typeof id === "string"))) return false;
    if (item.completedChallenges !== undefined && (!item.completedChallenges || typeof item.completedChallenges !== "object" || Array.isArray(item.completedChallenges))) return false;
    const attempts = item.challengeAttempts;
    if (attempts !== undefined && (!attempts || typeof attempts !== "object" || Array.isArray(attempts) ||
        !Object.values(attempts as Record<string, unknown>).every(value => Number.isInteger(value) && (value as number) >= 0 && (value as number) <= 2))) return false;
    return Object.values((item.completedChallenges ?? {}) as Record<string, unknown>).every(result => {
      if (!result || typeof result !== "object") return false;
      const challenge = result as Record<string, unknown>;
      return typeof challenge.success === "boolean" && Number.isFinite(challenge.total) && Number.isFinite(challenge.die);
    });
  });
}

function isValidItemCounts(value: unknown): value is Record<string, number> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value) &&
    Object.values(value as Record<string, unknown>).every(count => Number.isInteger(count) && (count as number) >= 0);
}

function hasValidCharacter(value: unknown): value is GameState["character"] {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  const character = value as Record<string, unknown>;
  const bonuses = character.permanentBonuses;
  return ["warrior", "scout", "thief", "technical"].includes(String(character.archetypeId ?? "")) &&
    Number.isFinite(character.fatigue) && (character.fatigue as number) >= 0 && (character.fatigue as number) <= 100 &&
    Number.isFinite(character.hospitalRestAvailableAt) && (character.hospitalRestAvailableAt as number) >= 0 &&
    isValidItemCounts(character.inventory) &&
    (bonuses === undefined || (
      Boolean(bonuses) && typeof bonuses === "object" && !Array.isArray(bonuses) &&
      Object.entries(bonuses as Record<string, unknown>).every(([stat, amount]) =>
        ["strength", "constitution", "agility", "perception"].includes(stat) &&
        Number.isInteger(amount) && (amount as number) >= 0
      )
    ));
}

function isCurrentSave(value: unknown): value is GameState {
  if (!hasValidCore(value)) return false;
  const save = value as unknown as GameState;
  return save.schemaVersion === 5 && hasValidCharacter(save.character) &&
    isValidInteriorProgress(save.interiorProgress) &&
    (save.bunkerStash === undefined || isValidItemCounts(save.bunkerStash));
}

function repairLargeBuildingFootprints(save: GameState): GameState {
  const oldSpace = save.spaces["surface-01"];
  const oldLevel = oldSpace?.levels.find(level => level.id === "surface-ground");
  if (!oldSpace || !oldLevel) return save;

  const { spaces, entities } = createInitialCity();
  const fixedLevel = spaces["surface-01"].levels[0];
  for (const [id, entity] of Object.entries(entities)) {
    const previous = save.entities[id];
    if (!previous || previous.type !== entity.type) continue;
    Object.assign(entity, previous, {
      x: entity.x, y: entity.y, width: entity.width, height: entity.height
    });
  }

  for (const row of fixedLevel.cells) for (const cell of row) {
    const previous = oldLevel.cells[cell.y]?.[cell.x];
    if (!previous) continue;
    cell.visibility = previous.visibility;
    cell.explored = previous.explored;
    if (previous.resource !== undefined) cell.resource = previous.resource;
    if (previous.amount !== undefined) cell.amount = previous.amount;
    if (previous.supported !== undefined) cell.supported = previous.supported;
    if (previous.machineId !== undefined) cell.machineId = previous.machineId;
  }

  for (const entity of Object.values(entities)) {
    if (entity.type !== "bridge" || entity.mode !== "repaired") continue;
    for (let dy = 0; dy < entity.height; dy++) for (let dx = 0; dx < entity.width; dx++) {
      const cell = fixedLevel.cells[entity.y + dy]?.[entity.x + dx];
      if (cell) {
        cell.walkable = true;
        cell.terrain = "bridge";
        cell.label = `${entity.label} réparé`;
      }
    }
  }

  return {
    ...save,
    spaces: {
      ...save.spaces,
      "surface-01": {
        ...oldSpace,
        levels: oldSpace.levels.map(level =>
          level.id === fixedLevel.id ? { ...fixedLevel, index: level.index, label: level.label } : level
        )
      }
    },
    entities
  };
}

function migrateSave(value: unknown): GameState | null {
  if (isCurrentSave(value)) return structuredClone(value);
  const version = value && typeof value === "object" ? (value as Record<string, unknown>).schemaVersion : null;
  if (!hasValidCore(value) || (version !== 2 && version !== 3 && version !== 4)) return null;
  const legacy = value as unknown as GameState;
  if (!isValidInteriorProgress(legacy.interiorProgress)) return null;
  if (version === 3 && (!legacy.character ||
      !["warrior", "scout", "thief", "technical"].includes(legacy.character.archetypeId) ||
      !Number.isFinite(legacy.character.fatigue) || legacy.character.fatigue < 0 || legacy.character.fatigue > 100)) return null;
  if (version === 4 && !hasValidCharacter(legacy.character)) return null;
  const interiorProgress = Object.fromEntries(Object.entries(legacy.interiorProgress ?? {}).map(([id, progress]) => [id, {
    ...progress,
    completedChallenges: progress.completedChallenges ?? {}
  }]));
  const migrated: GameState = {
    ...legacy,
    schemaVersion: 5,
    character: version === 2
      ? { archetypeId: "scout", fatigue: 0, hospitalRestAvailableAt: 0, inventory: {} }
      : {
          ...legacy.character,
          hospitalRestAvailableAt: version === 4 ? legacy.character.hospitalRestAvailableAt : 0,
          inventory: legacy.character?.inventory ?? {}
        },
    interiorProgress,
    bunkerStash: isValidItemCounts(legacy.bunkerStash) ? legacy.bunkerStash : {}
  };
  const repaired = repairLargeBuildingFootprints(migrated);
  return isCurrentSave(repaired) ? repaired : null;
}

export class SaveManager {
  private dbPromise: Promise<IDBDatabase> | null = null;
  private open(): Promise<IDBDatabase> {
    if (this.dbPromise) return this.dbPromise;
    this.dbPromise = new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 1);
      request.onupgradeneeded = () => {
        if (!request.result.objectStoreNames.contains(STORE)) request.result.createObjectStore(STORE);
      };
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error("La base de sauvegarde est bloquée par un autre onglet."));
    });
    return this.dbPromise;
  }

  async save(state: GameState): Promise<void> {
    const db = await this.open();
    const now = Date.now();
    const log = state.log.length > MAX_LOG_ENTRIES ? state.log.slice(-MAX_LOG_ENTRIES) : state.log;
    const snapshot = structuredClone({ ...state, log, lastSavedAt: now });
    await new Promise<void>((resolve, reject) => {
      const tx = db.transaction(STORE, "readwrite");
      tx.objectStore(STORE).put(snapshot, SAVE_KEY);
      tx.oncomplete = () => {
        state.lastSavedAt = now;
        resolve();
      };
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error ?? new Error("Écriture de sauvegarde annulée."));
    });
  }

  async load(): Promise<GameState | null> {
    const db = await this.open();
    return new Promise((resolve, reject) => {
      const request = db.transaction(STORE, "readonly").objectStore(STORE).get(SAVE_KEY);
      request.onsuccess = () => {
        const value: unknown = request.result;
        const restored = migrateSave(value);
        if (!restored) { resolve(null); return; }
        if ((value as { schemaVersion?: unknown } | null)?.schemaVersion !== 5) {
          void this.save(restored).then(() => resolve(restored)).catch(reject);
          return;
        }
        resolve(restored);
      };
      request.onerror = () => reject(request.error);
    });
  }

  exportSave(state: GameState): { filename: string; content: string } {
    const now = Date.now();
    const log = state.log.length > MAX_LOG_ENTRIES ? state.log.slice(-MAX_LOG_ENTRIES) : state.log;
    const snapshot = structuredClone({ ...state, log, lastSavedAt: now });
    const date = new Date(now).toISOString().slice(0, 10);
    return {
      filename: `apotycoon-save-${date}.json`,
      content: JSON.stringify(snapshot, null, 2),
    };
  }

  async importSave(jsonText: string): Promise<GameState> {
    let parsed: unknown;
    try {
      parsed = JSON.parse(jsonText);
    } catch {
      throw new Error("Le fichier sélectionné n'est pas un JSON valide.");
    }

    const restored = migrateSave(parsed);
    if (!restored) {
      throw new Error("Structure de sauvegarde invalide ou incompatible.");
    }

    await this.save(restored);
    return restored;
  }
}