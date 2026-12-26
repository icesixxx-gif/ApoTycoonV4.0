import type { Cell, CityEntityState } from "../core/types";

export interface AssetManifestEntry {
  id: string;
  file: string;
  label?: string;
  category?: string;
  rows?: number;
  cols?: number;
  footprint?: { width: number; height: number };
  states?: string[];
}

export interface AssetManifest {
  version?: number;
  assets: AssetManifestEntry[];
}

export interface BridgeMeta {
  entityId: string;
  tier: number;
  label: string;
}

export interface MapExportV1 {
  schemaVersion: 1;
  width: number;
  height: number;
  coreOffset: { x: number; y: number };
  cells: Cell[][];
  entities: Record<string, CityEntityState>;
  bridgeMeta: BridgeMeta[];
}