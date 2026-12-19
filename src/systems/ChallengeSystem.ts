import type { CharacterState } from "../core/types";
import { ARCHETYPES, type CharacterStat } from "../data/archetypes";
import { CharacterSystem } from "./CharacterSystem";

export interface D20Result {
  stat: CharacterStat;
  difficulty: number;
  dice: number[];
  die: number;
  attribute: number;
  archetypeBonus: number;
  fatiguePenalty: number;
  itemBonus: number;
  total: number;
  natural: "critical-success" | "critical-failure" | null;
  success: boolean;
}

export class ChallengeSystem {
  private readonly character = new CharacterSystem();

  rollD20(
    state: CharacterState,
    stat: CharacterStat,
    difficulty: number,
    advantage = false,
    random: () => number = Math.random,
    itemBonus = 0
  ): D20Result {
    const dice = [this.roll(random)];
    if (advantage) dice.push(this.roll(random));
    const die = Math.max(...dice);
    const archetype = ARCHETYPES[state.archetypeId];
    const attribute = archetype.attributes[stat] + (state.permanentBonuses?.[stat] ?? 0);
    const archetypeBonus = archetype.challengeBonus[stat] ?? 0;
    const fatiguePenalty = this.character.fatiguePenalty(state);
    const total = die + attribute + archetypeBonus + itemBonus - fatiguePenalty;
    const natural = die === 1 ? "critical-failure" : die === 20 ? "critical-success" : null;
    return {
      stat, difficulty, dice, die, attribute, archetypeBonus, fatiguePenalty, total, natural,
      itemBonus,
      success: natural === "critical-success" || (natural !== "critical-failure" && total >= difficulty)
    };
  }

  private roll(random: () => number): number {
    return Math.min(20, Math.max(1, Math.floor(random() * 20) + 1));
  }
}
