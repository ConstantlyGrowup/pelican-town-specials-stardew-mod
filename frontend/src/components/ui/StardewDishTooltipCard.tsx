import { BUFF_ATTRIBUTE_KEYS, type BlueprintFormValues } from "../../features/draft/blueprintForm";
import { useCopy, useLocale } from "../../i18n/locale";
import { metaDisplayLabel } from "../../i18n/metaLabels";
import { GameObjectIcon, SpecificIcon } from "./GameAssetIcon";

type Props = {
  iconPreviewUrl: string | null;
  dish: Pick<BlueprintFormValues,
    "displayName" | "categoryLabel" | "description" | "sellPrice" | "edibility" | "buff" | "ingredients"
  >;
};

export function StardewDishTooltipCard({ iconPreviewUrl, dish }: Props) {
  const copy = useCopy();
  const locale = useLocale();
  const { displayName, categoryLabel, description, sellPrice, edibility, buff, ingredients } = dish;
  // Same rounding as RecoverySpec in domain/dish.py, including odd edibility.
  const energy = Math.ceil(edibility * 2.5);
  const health = Math.floor(energy * 0.45);
  const valid = Number.isFinite(energy) && energy >= 0;
  return (
    <section className="stardew-dish" aria-label={copy.dishStats}>
      <header>
        <span className="stardew-dish__slot">
          {iconPreviewUrl && <img src={iconPreviewUrl} alt={copy.blueprintIconPreviewTitle} width={64} height={64} />}
        </span>
        <div>
          <h2>{displayName || copy.unnamedDraft}</h2>
          {categoryLabel && <span>{metaDisplayLabel(categoryLabel, locale)}</span>}
        </div>
      </header>
      {description && <p>{description}</p>}
      <div className="stardew-dish__stats">
        <span><SpecificIcon name="edibility" size={24} alt={copy.energyLabel} />{valid ? "+" + energy : "—"}</span>
        <span><SpecificIcon name="health" size={24} alt={copy.healthLabel} />{valid ? "+" + health : "—"}</span>
        <span><SpecificIcon name="sellPrice" size={24} alt={copy.sellPriceLabel + " (G)"} />{Number.isFinite(sellPrice) ? sellPrice + "G" : "—"}</span>
      </div>
      {buff && (
        <div className="stardew-dish__stats">
          {BUFF_ATTRIBUTE_KEYS.map((key) => {
            const value = buff.attributes[key];
            return value ? <span key={key}>{copy.buffAttributeLabels[key]} {value > 0 && "+"}{value}</span> : null;
          })}
          <span>{copy.buffMinutes.replace("{minutes}", String(buff.durationMinutes))}</span>
        </div>
      )}
      {ingredients.length > 0 && (
        <ul aria-label={copy.ingredientsLabel}>
          {ingredients.map(({ itemId, displayName, quantity }) => (
            <li key={itemId}>
              <GameObjectIcon itemId={itemId} size={24} alt={displayName} /> × {quantity}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
