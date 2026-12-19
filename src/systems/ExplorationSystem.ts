import type { GameState, Position } from "../core/types";
import { ResourceSystem } from "./ResourceSystem";

export type ExplorationResult =
  | { ok: true }
  | { ok: false; reason: "not-adjacent" | "not-explorable" | "insufficient-energy" };

/** Applies an exploration action without depending on the DOM or a renderer. */
export class ExplorationSystem {
  private readonly resources = new ResourceSystem();

  explore(state: GameState, target: Position, energyCost = 5): ExplorationResult {
    const current = state.currentPosition;
    if (
      current.worldId !== target.worldId ||
      current.spaceId !== target.spaceId ||
      current.levelId !== target.levelId ||
      Math.abs(current.x - target.x) + Math.abs(current.y - target.y) !== 1
    ) {
      return { ok: false, reason: "not-adjacent" };
    }

    const level = state.spaces[target.spaceId]?.levels.find(({ id }) => id === target.levelId);
    const cell = level?.cells[target.y]?.[target.x];
    if (!cell || cell.visibility !== "adjacent") return { ok: false, reason: "not-explorable" };
    if (!this.resources.spend(state, { energy: energyCost })) {
      return { ok: false, reason: "insufficient-energy" };
    }

    cell.visibility = "revealed";
    cell.explored = true;
    state.currentPosition = { ...target };
    state.selectedCell = { x: target.x, y: target.y };
    state.log.unshift(`Case ${target.x},${target.y} explorée.`);
    return { ok: true };
  }
}
