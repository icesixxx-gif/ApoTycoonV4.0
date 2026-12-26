import type { CityEntityType, Resources } from "../core/types";

export type ResourceCost = Partial<Resources>;

export interface RefitPlan {
  cost: ResourceCost;
  energy: number;
  production: ResourceCost;
}

export const REFIT: Partial<Record<CityEntityType, RefitPlan>> = {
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

export const BRIDGE_COST: readonly ResourceCost[] = [
  { scrap: 50, wood: 20, steel: 10, credits: 20 },
  { scrap: 70, wood: 30, steel: 15, credits: 10 }
];

export const RATION_COST = 2;
export const RATION_FATIGUE_RECOVERY = 25;
export const RATION_ENERGY_GAIN = 6;
export const MAX_ENERGY = 40;
