import type { ArchetypeId } from "../core/types";

export type CharacterStat = "strength" | "constitution" | "agility" | "perception";
export type CharacterAttributes = Record<CharacterStat, number>;

export interface ArchetypeDefinition {
  id: ArchetypeId;
  name: string;
  role: string;
  attributes: CharacterAttributes;
  challengeBonus: Partial<CharacterAttributes>;
  equipment: string;
  description: string;
}

// Stat blocks and passive test bonuses are carried over from the original prototype.
export const ARCHETYPES: Record<ArchetypeId, ArchetypeDefinition> = {
  warrior: {
    id: "warrior", name: "Guerrier", role: "Combat direct et force brute",
    attributes: { strength: 4, constitution: 3, agility: 2, perception: 2 },
    challengeBonus: { strength: 2 }, equipment: "Pistolet",
    description: "+2 aux tests de Force."
  },
  scout: {
    id: "scout", name: "Éclaireur", role: "Reconnaissance et découverte",
    attributes: { strength: 2, constitution: 2, agility: 3, perception: 4 },
    challengeBonus: { perception: 2 }, equipment: "Jumelles",
    description: "+2 aux tests de Perception."
  },
  thief: {
    id: "thief", name: "Voleur", role: "Discrétion et fouille",
    attributes: { strength: 2, constitution: 2, agility: 4, perception: 3 },
    challengeBonus: { agility: 2 }, equipment: "Kit de crochetage",
    description: "+2 aux tests d’Agilité."
  },
  technical: {
    id: "technical", name: "Technologique", role: "Recherche et réparation",
    attributes: { strength: 1, constitution: 2, agility: 3, perception: 5 },
    challengeBonus: {}, equipment: "Scanner de reliques",
    description: "Polyvalent en recherche et réparation."
  }
};

export const CHARACTER_STATS: { id: CharacterStat; label: string; short: string }[] = [
  { id: "strength", label: "Force", short: "F" },
  { id: "constitution", label: "Constitution", short: "C" },
  { id: "agility", label: "Agilité", short: "A" },
  { id: "perception", label: "Perception", short: "P" }
];
