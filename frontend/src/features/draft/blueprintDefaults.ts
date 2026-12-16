import { DEFAULT_BLUEPRINT_CATEGORY } from "../../i18n/metaLabels";
import type { BlueprintFormValues, BlueprintIngredientRow } from "./blueprintForm";

/**
 * Tech Pack T5A: a brand-new blueprint opens step 2 with values that already
 * pass every hard check, so the player only tweaks a few fields before the
 * 0-Token save. Everything here stays editable.
 */
export const DEFAULT_CATEGORY = DEFAULT_BLUEPRINT_CATEGORY;
export const DEFAULT_SELL_PRICE = 180;
export const DEFAULT_EDIBILITY = 45;
const DEFAULT_CATALOG_VERSION = "stardew-1.6.15-v1";

/** Two common vanilla ingredients that are always usable in a recipe. */
export const DEFAULT_INGREDIENT_IDS = ["246", "184"] as const;

/** The localized starting text, read from the copy catalog by the caller. */
export type BlueprintDefaultText = {
  name: string;
  description: string;
  ingredientNames: Record<(typeof DEFAULT_INGREDIENT_IDS)[number], string>;
};

const INTERNAL_NAME = /^[A-Za-z][A-Za-z0-9_]{2,47}$/;

/** True when the draft has never had its fields saved (a fresh blueprint). */
export function needsDefaults(values: BlueprintFormValues): boolean {
  return (
    !values.displayName.trim() &&
    !values.internalName.trim() &&
    !values.categoryLabel.trim() &&
    !values.description.trim() &&
    values.ingredients.length === 0 &&
    values.sellPrice === 0
  );
}

/** Fills only the empty fields of a fresh blueprint with valid starting values. */
export function withBlueprintDefaults(values: BlueprintFormValues, text: BlueprintDefaultText): BlueprintFormValues {
  const displayName = values.displayName.trim() || text.name;
  const ingredients: BlueprintIngredientRow[] =
    values.ingredients.length > 0
      ? values.ingredients
      : DEFAULT_INGREDIENT_IDS.map((itemId) => ({
          itemId,
          displayName: text.ingredientNames[itemId],
          quantity: 1,
          mappingReason: "catalog selection",
          catalogVersion: DEFAULT_CATALOG_VERSION,
        }));
  return {
    ...values,
    displayName,
    internalName: values.internalName.trim() || deriveInternalName(displayName),
    categoryLabel: values.categoryLabel.trim() || DEFAULT_CATEGORY,
    description: values.description.trim() || text.description,
    ingredients,
    sellPrice: values.sellPrice > 0 ? values.sellPrice : DEFAULT_SELL_PRICE,
    edibility: values.edibility > 0 ? values.edibility : DEFAULT_EDIBILITY,
  };
}

/**
 * A legal English `internalName` for any dish name: its Latin words in
 * PascalCase when there are enough of them, otherwise "Dish" plus a short
 * stable hash of the name (Chinese names, emoji, …).
 */
export function deriveInternalName(displayName: string): string {
  const words = displayName.normalize("NFKD").match(/[A-Za-z0-9]+/g) ?? [];
  let latin = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("");
  latin = latin.replace(/^[0-9]+/, "");
  if (latin.length >= 3 && INTERNAL_NAME.test(latin.slice(0, 48))) {
    return latin.slice(0, 48);
  }
  return `Dish${stableHash(displayName.trim() || "dish")}`;
}

/** FNV-1a 32-bit, base36: the same name always maps to the same identifier. */
function stableHash(text: string): string {
  let hash = 0x811c9dc5;
  for (const char of text) {
    hash ^= char.codePointAt(0) ?? 0;
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(36).padStart(7, "0");
}
