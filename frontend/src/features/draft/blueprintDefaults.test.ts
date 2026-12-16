import { describe, expect, it } from "vitest";
import { catalogs } from "../../i18n/copy";
import { hardGameplayIssues, type BlueprintFormValues } from "./blueprintForm";
import { deriveInternalName, needsDefaults, withBlueprintDefaults } from "./blueprintDefaults";

const blank: BlueprintFormValues = {
  displayName: "",
  internalName: "",
  categoryLabel: "",
  description: "",
  tags: "",
  ingredients: [],
  edibility: 0,
  sellPrice: 0,
  isDrink: false,
  recipeUnlock: "DEFAULT",
  buff: null,
};

const LEGAL = /^[A-Za-z][A-Za-z0-9_]{2,47}$/;

function textFor(locale: "zh-CN" | "en-US") {
  const copy = catalogs[locale];
  return {
    name: copy.blueprintDefaultName,
    description: copy.blueprintDefaultDescription,
    ingredientNames: copy.blueprintDefaultIngredientNames,
  };
}

describe("blueprint defaults (Tech Pack T5A)", () => {
  it("prefills a fresh blueprint with values that pass every hard check", () => {
    expect(needsDefaults(blank)).toBe(true);
    const zh = withBlueprintDefaults(blank, textFor("zh-CN"));
    expect(zh).toMatchObject({ displayName: "我的新料理", categoryLabel: "家常", sellPrice: 180, edibility: 45 });
    expect(zh.ingredients.map((item) => [item.itemId, item.displayName])).toEqual([
      ["246", "大麦粉"],
      ["184", "牛奶"],
    ]);
    expect(zh.description.length).toBeGreaterThan(0);
    expect(zh.internalName).toMatch(LEGAL);
    expect(hardGameplayIssues(zh)).toEqual([]);
    expect(needsDefaults(zh)).toBe(false);

    const en = withBlueprintDefaults(blank, textFor("en-US"));
    expect(en.displayName).toBe("My New Dish");
    expect(en.internalName).toBe("MyNewDish");
    expect(en.ingredients[1].displayName).toBe("Milk");
  });

  it("never overwrites what the player already filled in", () => {
    const partial = { ...blank, displayName: "南瓜汤", sellPrice: 99 };
    expect(needsDefaults(partial)).toBe(false);
    const filled = withBlueprintDefaults(partial, textFor("zh-CN"));
    expect(filled.displayName).toBe("南瓜汤");
    expect(filled.sellPrice).toBe(99);
  });

  it("derives a legal, stable English internal name from any dish name", () => {
    expect(deriveInternalName("Maple Pancakes")).toBe("MaplePancakes");
    expect(deriveInternalName("3 cheese pizza")).toBe("CheesePizza");
    const chinese = deriveInternalName("桂花乌龙奶茶");
    expect(chinese).toMatch(LEGAL);
    expect(chinese.startsWith("Dish")).toBe(true);
    expect(deriveInternalName("桂花乌龙奶茶")).toBe(chinese);
    expect(deriveInternalName("桂花乌龙")).not.toBe(chinese);
    expect(deriveInternalName("")).toMatch(LEGAL);
    expect(deriveInternalName("x".repeat(80))).toMatch(LEGAL);
  });
});
