export type SpaceType = "surface" | "building" | "mine";
export type TerrainType = "bunker" | "road" | "ruin" | "factory" | "grass" | "rock" | "shaft" | "gallery" | "ore" | "room" | "stairs" | "elevator"
  | "house" | "shop" | "workshop" | "apartment" | "warehouse" | "police" | "hospital" | "mall" | "prairie" | "forest" | "hills" | "mountain" | "water" | "bridge" | "empty";
export type Visibility = "unknown" | "adjacent" | "revealed" | "restored";
export type ConnectorType = "stairs" | "elevator" | "ladder" | "shaft" | "door";
export type CityEntityType = Exclude<TerrainType, "empty" | "water" | "ruin" | "grass" | "rock" | "shaft" | "gallery" | "ore" | "room" | "stairs" | "elevator">;

export interface Position {
  worldId: string;
  spaceId: string;
  levelId: string;
  x: number;
  y: number;
}
export interface Cell {
  x: number;
  y: number;
  terrain: TerrainType;
  visibility: Visibility;
  walkable: boolean;
  explored: boolean;
  resource?: "scrap" | "wood" | "stone" | "steel" | "copper" | "gold" | "food" | "technology";
  amount?: number;
  supported?: boolean;
  machineId?: string;
  label?: string;
  entityId?: string;
}
export interface CityEntityState {
  type: CityEntityType;
  label: string;
  description: string;
  mode: "ruined" | "recycled" | "restored" | "repaired";
  level: number;
  x: number;
  y: number;
  width: number;
  height: number;
}
export interface InteriorProgress {
  visitedRoomIds: string[];
  searchedRoomIds?: string[];
  completedChallenges?: Record<string, { success: boolean; total: number; die: number }>;
  challengeAttempts?: Record<string, number>;
  rewardClaimed?: boolean;
}
export type ArchetypeId = "warrior" | "scout" | "thief" | "technical";
export interface CharacterState {
  archetypeId: ArchetypeId;
  fatigue: number;
  hospitalRestAvailableAt: number;
  inventory: Record<string, number>;
  permanentBonuses?: Partial<Record<"strength" | "constitution" | "agility" | "perception", number>>;
}
export interface Level {
  id: string;
  index: number;
  label: string;
  width: number;
  height: number;
  cells: Cell[][];
}
export interface Connector {
  id: string;
  type: ConnectorType;
  from: Position;
  to: Position;
  unlocked: boolean;
  label: string;
}
export interface Space {
  id: string;
  type: SpaceType;
  name: string;
  levels: Level[];
  connectors: Connector[];
}
export interface Resources {
  energy: number;
  scrap: number;
  credits: number;
  wood: number;
  stone: number;
  steel: number;
  food: number;
  technology: number;
  copper: number;
}
export interface GameState {
  schemaVersion: number;
  worldId: string;
  currentPosition: Position;
  spaces: Record<string, Space>;
  entities: Record<string, CityEntityState>;
  resources: Resources;
  character: CharacterState;
  selectedCell: { x: number; y: number } | null;
  explorationCount: number;
  interiorProgress?: Record<string, InteriorProgress>;
  bunkerStash?: Record<string, number>;
  log: string[];
  lastSavedAt?: number;
}