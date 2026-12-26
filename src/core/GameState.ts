import type { GameState, Resources } from "./types";
import { createInitialCity } from "../data/world";

export const INITIAL_RESOURCES: Resources = {
  energy: 24, scrap: 18, credits: 10, wood: 4, stone: 3,
  steel: 2, food: 8, technology: 0, copper: 0
};

export function createInitialState(): GameState {
  const { spaces, entities } = createInitialCity();
  return {
    schemaVersion: 5,
    worldId: "world-01",
    currentPosition: { worldId: "world-01", spaceId: "surface-01", levelId: "surface-ground", x: 45, y: 48 },
    spaces,
    entities,
    resources: { ...INITIAL_RESOURCES },
    character: { archetypeId: "scout", fatigue: 0, hospitalRestAvailableAt: 0, inventory: {}, permanentBonuses: {} },
    selectedCell: null,
    explorationCount: 0,
    bunkerStash: {},
    log: ["L’expédition quitte le Bunker 7. Le centre-ville s’étend sous les cendres."]
  };
}
