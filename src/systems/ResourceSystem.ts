import type { GameState, Resources } from "../core/types";
export class ResourceSystem {
  spend(state: GameState, cost: Partial<Resources>): boolean {
    const entries = Object.entries(cost);
    const resourceKeys = new Set(Object.keys(state.resources));
    if (entries.some(([key, value]) =>
      !resourceKeys.has(key) || !Number.isFinite(value) || (value ?? 0) < 0
    )) return false;
    for (const [key, value] of entries) {
      if ((state.resources[key as keyof Resources] ?? 0) < (value ?? 0)) return false;
    }
    for (const [key, value] of entries) {
      const resource = key as keyof Resources;
      state.resources[resource] -= value ?? 0;
    }
    return true;
  }
  add(state: GameState, gains: Partial<Resources>): void {
    for (const [key, value] of Object.entries(gains)) {
      if (!(key in state.resources) || !Number.isFinite(value) || (value ?? 0) < 0) continue;
      const resource = key as keyof Resources;
      state.resources[resource] += value ?? 0;
    }
  }
}
