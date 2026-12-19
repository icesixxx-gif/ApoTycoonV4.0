import type { Cell, Level } from "../core/types";
export function createGrid(id: string, label: string, width: number, height: number, factory: (x: number, y: number) => Cell): Level {
  return { id, index: 0, label, width, height,
    cells: Array.from({ length: height }, (_, y) => Array.from({ length: width }, (_, x) => factory(x, y))) };
}
