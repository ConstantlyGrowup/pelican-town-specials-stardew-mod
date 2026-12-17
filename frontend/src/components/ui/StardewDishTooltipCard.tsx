import { BUFF_ATTRIBUTE_KEYS, recoveryForEdibility, type BlueprintFormValues } from "../../features/draft/blueprintForm";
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
  const recovery = recoveryForEdibility(edibility);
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
        <span><SpecificIcon name="edibility" size={24} alt={copy.energyLabel} />{recovery ? "+" + recovery.energy : "—"}</span>
        <span><SpecificIcon name="health" size={24} alt={copy.healthLabel} />{recovery ? "+" + recovery.health : "—"}</span>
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
