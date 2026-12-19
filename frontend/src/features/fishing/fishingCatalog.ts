/**
 * The eight-fish pool of the Ask Gus waiting-room minigame (Tech Pack T3B).
 *
 * Weights add up to 100. `difficulty` (0..1) sets the tier: how wide the green
 * bar is, how fast the meter fills and drains, and how often and how far a
 * fish darts; `motion` shapes where it likes to swim.
 */

import fishCarp from "../../assets/fishing/fish-carp.png";
import fishLargemouthBass from "../../assets/fishing/fish-largemouth-bass.png";
import fishLavaEel from "../../assets/fishing/fish-lava-eel.png";
import fishLegend from "../../assets/fishing/fish-legend.png";
import fishPufferfish from "../../assets/fishing/fish-pufferfish.png";
import fishRainbowTrout from "../../assets/fishing/fish-rainbow-trout.png";
import fishSardine from "../../assets/fishing/fish-sardine.png";
import fishSunfish from "../../assets/fishing/fish-sunfish.png";

export type FishSpeciesId =
  | "sunfish"
  | "carp"
  | "sardine"
  | "rainbow-trout"
  | "largemouth-bass"
  | "pufferfish"
  | "lava-eel"
  | "legend";

export type FishMotion = "SMOOTH" | "MIXED" | "FLOATER" | "SINKER" | "DART";

export type RewardStickerId =
  | "reward-golden-star"
  | "reward-pearl-glaze"
  | "reward-legend-crown"
  | "reward-iridium-sparkle";

export type FishSpecies = {
  id: FishSpeciesId;
  basePrice: number;
  /** Relative bite weight; the pool sums to 100. */
  weight: number;
  motion: FishMotion;
  difficulty: number;
  sprite: string;
  rewardStickerId: RewardStickerId | null;
};

export const FISH_SPECIES: readonly FishSpecies[] = [
  { id: "sunfish", basePrice: 30, weight: 22, motion: "SMOOTH", difficulty: 0.1, sprite: fishSunfish, rewardStickerId: null },
  { id: "carp", basePrice: 30, weight: 22, motion: "MIXED", difficulty: 0.16, sprite: fishCarp, rewardStickerId: null },
  { id: "sardine", basePrice: 40, weight: 18, motion: "MIXED", difficulty: 0.28, sprite: fishSardine, rewardStickerId: null },
  { id: "rainbow-trout", basePrice: 80, weight: 14, motion: "SMOOTH", difficulty: 0.42, sprite: fishRainbowTrout, rewardStickerId: null },
  { id: "largemouth-bass", basePrice: 140, weight: 11, motion: "MIXED", difficulty: 0.56, sprite: fishLargemouthBass, rewardStickerId: null },
  { id: "pufferfish", basePrice: 300, weight: 7, motion: "FLOATER", difficulty: 0.74, sprite: fishPufferfish, rewardStickerId: "reward-golden-star" },
  { id: "lava-eel", basePrice: 900, weight: 4, motion: "SINKER", difficulty: 0.87, sprite: fishLavaEel, rewardStickerId: "reward-pearl-glaze" },
  { id: "legend", basePrice: 3000, weight: 2, motion: "DART", difficulty: 0.97, sprite: fishLegend, rewardStickerId: "reward-legend-crown" },
];

export const TOTAL_WEIGHT = FISH_SPECIES.reduce((sum, species) => sum + species.weight, 0);

export function speciesById(id: string): FishSpecies | undefined {
  return FISH_SPECIES.find((species) => species.id === id);
}

/** Map a uniform `roll` in [0, 1) onto the weighted pool. */
export function pickSpecies(roll: number): FishSpecies {
  let remaining = Math.min(Math.max(roll, 0), 0.999999) * TOTAL_WEIGHT;
  for (const species of FISH_SPECIES) {
    if (remaining < species.weight) {
      return species;
    }
    remaining -= species.weight;
  }
  return FISH_SPECIES[FISH_SPECIES.length - 1];
}
