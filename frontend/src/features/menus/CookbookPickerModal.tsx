import { useMemo, useState } from "react";
import { assetUrl } from "../../api/client";
import type { components } from "../../api/generated/schema";
import { PixelModal } from "../../components/ui/PixelModal";
import { useCopy } from "../../i18n/locale";

type CookbookDishSummary = components["schemas"]["CookbookDishSummary"];

export const PICKER_PAGE_SIZE = 8;

type CookbookPickerModalProps = {
  dishes: CookbookDishSummary[];
  /** Dishes already on the menu show as added. */
  inMenu: ReadonlySet<string>;
  /** 1-based page the dishes go onto. */
  targetPage: number;
  full: boolean;
  busy: boolean;
  onAdd: (dish: CookbookDishSummary) => void;
  onClose: () => void;
};

export function matchesQuery(dish: CookbookDishSummary, query: string): boolean {
  const needle = query.trim().toLowerCase();
  if (!needle) return true;
  return [dish.displayName, dish.categoryLabel, ...(dish.tags ?? [])].some((value) =>
    value.toLowerCase().includes(needle),
  );
}

/** Pick dishes from the cookbook: search, 8 per page, add several in a row. */
export function CookbookPickerModal({
  dishes,
  inMenu,
  targetPage,
  full,
  busy,
  onAdd,
  onClose,
}: CookbookPickerModalProps) {
  const copy = useCopy();
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const filtered = useMemo(() => dishes.filter((dish) => matchesQuery(dish, query)), [dishes, query]);
  const pageCount = Math.max(1, Math.ceil(filtered.length / PICKER_PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const visible = filtered.slice(current * PICKER_PAGE_SIZE, (current + 1) * PICKER_PAGE_SIZE);

  return (
    <PixelModal
      title={copy.menuPickerTitle}
      description={copy.menuPickerHint.replace("{page}", String(targetPage))}
      onClose={onClose}
      footer={
        <button className="btn btn-primary" type="button" onClick={onClose}>
          {copy.menuPickerDone}
        </button>
      }
    >
      <div className="menu-picker">
        <input
          type="search"
          className="menu-picker__search"
          aria-label={copy.menuPickerSearch}
          placeholder={copy.menuPickerSearch}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
        />
        {full && <p className="hint">{copy.menuPickerFull}</p>}
        {filtered.length === 0 ? (
          <p className="hint">{dishes.length === 0 ? copy.menuCookbookEmpty : copy.menuPickerNoMatch}</p>
        ) : (
          <ul className="menu-picker__grid">
            {visible.map((dish) => {
              const added = inMenu.has(dish.dishId);
              const photo = assetUrl(dish.originalImageAssetId ?? dish.previewAssetId);
              const icon = assetUrl(dish.icon16AssetId);
              // Tech Pack T4D: pixel-only dishes show their icon, enlarged and crisp.
              const cover = photo ?? icon;
              return (
                <li key={dish.dishId} className={`menu-picker__dish${added ? " is-added" : ""}`}>
                  <span className={`menu-picker__photo${photo ? "" : " is-pixel"}`}>
                    {cover && <img src={cover} alt="" loading="lazy" />}
                  </span>
                  <span className="menu-picker__info">
                    <strong>{dish.displayName}</strong>
                    <small>
                      {icon && <img src={icon} alt="" width={16} height={16} />}
                      {dish.categoryLabel}
                      {dish.sellPrice != null && ` · ${dish.sellPrice}G`}
                    </small>
                  </span>
                  <button
                    type="button"
                    className="btn btn-small"
                    disabled={added || full || busy}
                    aria-label={
                      added
                        ? copy.menuDishAddedLabel.replace("{name}", dish.displayName)
                        : copy.menuAddDishToPage
                            .replace("{name}", dish.displayName)
                            .replace("{page}", String(targetPage))
                    }
                    onClick={() => onAdd(dish)}
                  >
                    {added ? copy.menuDishAdded : copy.menuAddToPage.replace("{page}", String(targetPage))}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
        {pageCount > 1 && (
          <div className="menu-picker__pager">
            <button
              type="button"
              className="btn btn-small"
              disabled={current === 0}
              onClick={() => setPage(current - 1)}
            >
              {copy.menuPickerPrev}
            </button>
            <span>
              {copy.menuPickerPage.replace("{page}", String(current + 1)).replace("{total}", String(pageCount))}
            </span>
            <button
              type="button"
              className="btn btn-small"
              disabled={current >= pageCount - 1}
              onClick={() => setPage(current + 1)}
            >
              {copy.menuPickerNext}
            </button>
          </div>
        )}
      </div>
    </PixelModal>
  );
}
