import type { GameState, Position } from "../core/types";
import { findConnector, sameLevel } from "../world/Navigation";
export class MovementSystem {
  canMove(state: GameState, destination: Position): boolean {
    const current = state.currentPosition;
    if (sameLevel(current, destination)) {
      if (Math.abs(current.x - destination.x) + Math.abs(current.y - destination.y) !== 1) return false;
      const level = state.spaces[destination.spaceId]?.levels.find((item) => item.id === destination.levelId);
      const cell = level?.cells[destination.y]?.[destination.x];
      return Boolean(cell?.walkable && (cell.visibility === "revealed" || cell.visibility === "restored"));
    }
    return Boolean(findConnector(state, current, destination));
  }
}
