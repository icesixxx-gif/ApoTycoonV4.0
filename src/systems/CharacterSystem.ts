import type { ArchetypeId, CharacterState } from "../core/types";
import { ARCHETYPES } from "../data/archetypes";

export const CHARACTER_RULES = {
  maxFatigue: 100,
  maxHealth: 100,
  minimumHealth: 50,
  healthLossPerFatigue: 0.5,
  fatiguePenaltyThreshold: 60,
  fatiguePenaltyAtThreshold: 2,
  fatiguePenaltyHighThreshold: 80,
  fatiguePenaltyHigh: 4,
  constitutionFatigueReductionPerPoint: 0.05,
  fatiguePerEnergySpent: 3,
  energyRegenMinimumFactor: 0.1,
  restoredSiteRestFatigue: 60,
  bunkerRestFatigue: 60,
  bunkerRestEnergy: 10,
  hospitalRestFatigue: 100,
  hospitalRestEnergy: 4,
  hospitalRestCooldownMs: 90_000
} as const;

export class CharacterSystem {
  create(archetypeId: ArchetypeId = "scout"): CharacterState {
    return { archetypeId, fatigue: 0, hospitalRestAvailableAt: 0, inventory: {}, permanentBonuses: {} };
  }

  selectArchetype(character: CharacterState, archetypeId: ArchetypeId): void {
    character.archetypeId = archetypeId;
  }

  healthIndex(character: CharacterState): number {
    const fatigueLoss = Math.round(character.fatigue * CHARACTER_RULES.healthLossPerFatigue);
    return Math.max(CHARACTER_RULES.minimumHealth, CHARACTER_RULES.maxHealth - fatigueLoss);
  }

  energyRegenMultiplier(character: CharacterState): number {
    return Math.max(CHARACTER_RULES.energyRegenMinimumFactor, 1 - character.fatigue / CHARACTER_RULES.maxFatigue);
  }

  fatiguePenalty(character: CharacterState): number {
    if (character.fatigue >= CHARACTER_RULES.fatiguePenaltyHighThreshold) return CHARACTER_RULES.fatiguePenaltyHigh;
    if (character.fatigue >= CHARACTER_RULES.fatiguePenaltyThreshold) return CHARACTER_RULES.fatiguePenaltyAtThreshold;
    return 0;
  }

  addFatigue(character: CharacterState, baseAmount: number): number {
    const constitution = ARCHETYPES[character.archetypeId].attributes.constitution;
    const amount = Math.max(1, Math.round(baseAmount * (1 - CHARACTER_RULES.constitutionFatigueReductionPerPoint * constitution)));
    const before = character.fatigue;
    character.fatigue = Math.min(CHARACTER_RULES.maxFatigue, character.fatigue + amount);
    return character.fatigue - before;
  }

  restAtBunker(character: CharacterState): number {
    const before = character.fatigue;
    character.fatigue = Math.max(0, character.fatigue - CHARACTER_RULES.bunkerRestFatigue);
    return before - character.fatigue;
  }

  restAtRestoredSite(character: CharacterState): number {
    const before = character.fatigue;
    character.fatigue = Math.max(0, character.fatigue - CHARACTER_RULES.restoredSiteRestFatigue);
    return before - character.fatigue;
  }

  hospitalRest(character: CharacterState, now: number): { recovered: number; availableAt: number } | null {
    if (now < character.hospitalRestAvailableAt) return null;
    const before = character.fatigue;
    character.fatigue = Math.max(0, character.fatigue - CHARACTER_RULES.hospitalRestFatigue);
    character.hospitalRestAvailableAt = now + CHARACTER_RULES.hospitalRestCooldownMs;
    return { recovered: before - character.fatigue, availableAt: character.hospitalRestAvailableAt };
  }

  hospitalRestCooldown(character: CharacterState, now: number): number {
    return Math.max(0, character.hospitalRestAvailableAt - now);
  }
}
