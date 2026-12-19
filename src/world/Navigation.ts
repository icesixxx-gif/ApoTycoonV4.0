import type { GameState, Position } from "../core/types";
export function sameLevel(a: Position, b: Position): boolean {
  return a.worldId === b.worldId && a.spaceId === b.spaceId && a.levelId === b.levelId;
}
export function findConnector(state: GameState, from: Position, to: Position) {
  return Object.values(state.spaces).flatMap((space) => space.connectors)
    .find((connector) => connector.unlocked &&
      sameLevel(connector.from, from) && connector.from.x === from.x && connector.from.y === from.y &&
      connector.to.worldId === to.worldId && connector.to.spaceId === to.spaceId &&
      connector.to.levelId === to.levelId && connector.to.x === to.x && connector.to.y === to.y);
}
