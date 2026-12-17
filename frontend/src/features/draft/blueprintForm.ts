import type { components } from "../../api/generated/schema";

type DraftView = components["schemas"]["DraftView"];
type BlueprintPresentationInput = components["schemas"]["BlueprintPresentationInput"];
type BlueprintGameplayInput = components["schemas"]["BlueprintGameplayInput"];
type BlueprintBuffInput = components["schemas"]["BlueprintBuffInput"];
type RecipeUnlock = components["schemas"]["RecipeUnlock"];

export type BlueprintIngredientRow = {
  itemId: string;
  displayName: string;
  quantity: number;
  mappingReason: string;
  catalogVersion: string;
};

export type BlueprintFormValues = {
  displayName: string;
  internalName: string;
  categoryLabel: string;
  description: string;
  tags: string;
  ingredients: BlueprintIngredientRow[];
  edibility: number;
  sellPrice: number;
  isDrink: boolean;
  recipeUnlock: RecipeUnlock;
  buff: BlueprintBuffInput | null;
};

type DraftGameplay = NonNullable<DraftView["gameplay"]>;
type DraftBuff = DraftGameplay["buff"];

export function buffToInput(buff: DraftBuff): BlueprintBuffInput | null {
  if (!buff) {
    return null;
  }
  return {
    id: buff.id,
    durationMinutes: buff.durationMinutes,
    isDebuff: buff.isDebuff,
    attributes: {
      farmingLevel: buff.attributes.farmingLevel,
      fishingLevel: buff.attributes.fishingLevel,
      miningLevel: buff.attributes.miningLevel,
      foragingLevel: buff.attributes.foragingLevel,
      combatLevel: buff.attributes.combatLevel,
      luckLevel: buff.attributes.luckLevel,
      attack: buff.attributes.attack,
      defense: buff.attributes.defense,
      immunity: buff.attributes.immunity,
      magneticRadius: buff.attributes.magneticRadius,
      maxStamina: buff.attributes.maxStamina,
      speed: buff.attributes.speed,
    },
  };
}

export function fromDraftView(draft: DraftView): BlueprintFormValues {
  const presentation = draft.presentation;
  const gameplay = draft.gameplay;
  return {
    displayName: presentation?.displayName ?? "",
    internalName: presentation?.internalName ?? "",
    categoryLabel: presentation?.categoryLabel ?? "",
    description: presentation?.description ?? "",
    tags: presentation?.tags?.join(", ") ?? "",
    ingredients:
      gameplay?.ingredients.map((ingredient) => ({
        itemId: ingredient.itemId,
        displayName: ingredient.displayName,
        quantity: ingredient.quantity,
        mappingReason: ingredient.mappingReason,
        catalogVersion: ingredient.catalogVersion,
      })) ?? [],
    edibility: gameplay?.recovery.edibility ?? 0,
    sellPrice: gameplay?.sellPrice ?? 0,
    isDrink: gameplay?.isDrink ?? false,
    recipeUnlock: gameplay?.recipeUnlock ?? "DEFAULT",
    buff: buffToInput(gameplay?.buff ?? null),
  };
}

export function toPatchInput(values: BlueprintFormValues): {
  presentation: BlueprintPresentationInput;
  gameplay: BlueprintGameplayInput;
} {
  return {
    presentation: {
      displayName: values.displayName,
      internalName: values.internalName,
      categoryLabel: values.categoryLabel,
      description: values.description,
      tags: values.tags
        .split(",")
        .map((tag) => tag.trim())
        .filter(Boolean),
    },
    gameplay: {
      ingredients: values.ingredients,
      recovery: { edibility: values.edibility },
      sellPrice: values.sellPrice,
      isDrink: values.isDrink,
      recipeUnlock: values.recipeUnlock,
      buff: values.buff,
    },
  };
}

// --- Tech Pack T3: hard gameplay bounds (mirrors catalog/gameplay_rules.py) ---

export const MAX_BLUEPRINT_INGREDIENTS = 5;
export const SELL_PRICE_RANGE = { min: 1, max: 50000 } as const;
export const EDIBILITY_RANGE = { min: 0, max: 500 } as const;
export const BUFF_DURATION_RANGE = { min: 10, max: 1440, step: 10 } as const;

export type BuffAttributeKey = keyof BlueprintBuffInput["attributes"];

export const BUFF_ATTRIBUTE_RANGES: Record<BuffAttributeKey, { min: number; max: number }> = {
  farmingLevel: { min: 0, max: 10 },
  fishingLevel: { min: 0, max: 10 },
  miningLevel: { min: 0, max: 10 },
  foragingLevel: { min: 0, max: 10 },
  combatLevel: { min: 0, max: 10 },
  luckLevel: { min: 0, max: 10 },
  attack: { min: 0, max: 10 },
  defense: { min: 0, max: 10 },
  immunity: { min: 0, max: 10 },
  speed: { min: 0, max: 10 },
  maxStamina: { min: 0, max: 200 },
  magneticRadius: { min: 0, max: 256 },
};

export const BUFF_ATTRIBUTE_KEYS = Object.keys(BUFF_ATTRIBUTE_RANGES) as BuffAttributeKey[];

export type HardIssue =
  | { kind: "ingredientCount" }
  | { kind: "sellPrice" }
  | { kind: "edibility" }
  | { kind: "buffDuration" }
  | { kind: "buffNeedsAttribute" }
  | { kind: "buffAttribute"; attribute: BuffAttributeKey; min: number; max: number };

function inRange(value: number, range: { min: number; max: number }): boolean {
  return Number.isInteger(value) && value >= range.min && value <= range.max;
}

/** Same integer rounding as RecoverySpec in domain/dish.py for both live previews. */
export function recoveryForEdibility(edibility: number) {
  if (!inRange(edibility, EDIBILITY_RANGE)) return null;
  const energy = Math.ceil(edibility * 2.5);
  return { energy, health: Math.floor(energy * 0.45) };
}

/** Blocking gameplay problems; an empty list means the values may be saved and archived. */
export function hardGameplayIssues(values: BlueprintFormValues): HardIssue[] {
  const issues: HardIssue[] = [];
  if (values.ingredients.length < 1 || values.ingredients.length > MAX_BLUEPRINT_INGREDIENTS) {
    issues.push({ kind: "ingredientCount" });
  }
  if (!inRange(values.sellPrice, SELL_PRICE_RANGE)) {
    issues.push({ kind: "sellPrice" });
  }
  if (!inRange(values.edibility, EDIBILITY_RANGE)) {
    issues.push({ kind: "edibility" });
  }
  const buff = values.buff;
  if (buff) {
    if (
      !inRange(buff.durationMinutes, BUFF_DURATION_RANGE) ||
      buff.durationMinutes % BUFF_DURATION_RANGE.step !== 0
    ) {
      issues.push({ kind: "buffDuration" });
    }
    let anyNonZero = false;
    for (const attribute of BUFF_ATTRIBUTE_KEYS) {
      const value = buff.attributes[attribute] ?? 0;
      if (value !== 0) {
        anyNonZero = true;
      }
      const range = BUFF_ATTRIBUTE_RANGES[attribute];
      if (!inRange(value, range)) {
        issues.push({ kind: "buffAttribute", attribute, ...range });
      }
    }
    if (!anyNonZero) {
      issues.push({ kind: "buffNeedsAttribute" });
    }
  }
  return issues;
}

export function newBuff(): BlueprintBuffInput {
  return {
    id: "pelican_blueprint_buff",
    durationMinutes: 120,
    isDebuff: false,
    attributes: {
      farmingLevel: 0,
      fishingLevel: 0,
      miningLevel: 0,
      foragingLevel: 0,
      combatLevel: 0,
      luckLevel: 0,
      attack: 0,
      defense: 0,
      immunity: 0,
      magneticRadius: 0,
      maxStamina: 0,
      speed: 1,
    },
  };
}
