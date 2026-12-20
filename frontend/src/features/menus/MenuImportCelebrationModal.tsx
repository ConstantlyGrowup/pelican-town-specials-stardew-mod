import type { CSSProperties } from "react";
import { assetUrl } from "../../api/client";
import type { components } from "../../api/generated/schema";
import celebrationUrl from "../../assets/ui/t7/menu-import-celebration.png";
import unknownDishUrl from "../../assets/ui/t7/icon-photo-dish.png";
import { PixelModal } from "../../components/ui/PixelModal";
import { useCopy } from "../../i18n/locale";

type MenuDetailView = components["schemas"]["MenuDetailView"];
type MenuDishView = components["schemas"]["MenuDishView"];

type MenuImportCelebrationModalProps = {
  menu: MenuDetailView;
  onOpenMenu: () => void;
  onOpenCookbook: () => void;
  onClose: () => void;
};

/** Each dish pops onto the shelf this long after the previous one. */
export const UNBOX_STAGGER_MS = 90;

function importedDishes(menu: MenuDetailView): MenuDishView[] {
  const seen = new Set<string>();
  const dishes: MenuDishView[] = [];
  for (const item of menu.items) {
    if (!item.dish || seen.has(item.dish.dishId)) continue;
    seen.add(item.dish.dishId);
    dishes.push(item.dish);
  }
  return dishes;
}

/**
 * Kairosoft-style "unboxing" right after a friend's `.ptsmenu` import
 * (Tech Pack T7C): the chef unrolls the menu scroll, then every dish's 16×16
 * icon hops onto the Cookbook shelf one after another. With reduced motion the
 * finished shelf is shown at once.
 */
export function MenuImportCelebrationModal({
  menu,
  onOpenMenu,
  onOpenCookbook,
  onClose,
}: MenuImportCelebrationModalProps) {
  const copy = useCopy();
  const dishes = importedDishes(menu);
  const count = String(dishes.length);
  const author = menu.importedFromAuthor;
  const reused = menu.reusedDishCount > 0;
  const description = author
    ? (reused ? copy.menuUnboxedBy : copy.menuUnboxFrom).replace("{count}", count).replace("{author}", () => author)
    : (reused ? copy.menuUnboxed : copy.menuUnboxFromFriend).replace("{count}", count);
  const summary = reused
    ? [
        menu.importedDishCount > 0 && copy.menuNewDishes.replace("{count}", String(menu.importedDishCount)),
        copy.menuReusedDishes.replace("{count}", String(menu.reusedDishCount)),
      ].filter(Boolean).join(" · ")
    : copy.menuUnboxCount.replace("{count}", count);

  return (
    <PixelModal
      title={menu.title}
      description={description}
      onClose={onClose}
      className="import-unboxing"
      footer={
        <>
          <button className="btn btn-primary" type="button" onClick={onOpenMenu}>
            {copy.menuUnboxOpen}
          </button>
          <button className="btn" type="button" onClick={onOpenCookbook}>
            {copy.menuUnboxCookbook}
          </button>
        </>
      }
    >
      <figure className="import-unboxing__stage">
        <img
          className="import-unboxing__scene"
          src={celebrationUrl}
          alt={copy.menuUnboxSceneAlt}
          width={320}
          height={180}
        />
      </figure>
      <section className="import-unboxing__tray" aria-label={reused ? summary : copy.menuUnboxShelf}>
        <ul className="import-unboxing__dishes">
          {dishes.map((dish, index) => (
            <li
              key={dish.dishId}
              className="import-unboxing__dish"
              style={{ "--unbox-delay": `${index * UNBOX_STAGGER_MS}ms` } as CSSProperties}
            >
              <span className="import-unboxing__plate">
                <img
                  src={assetUrl(dish.icon16AssetId) ?? unknownDishUrl}
                  alt=""
                  width={32}
                  height={32}
                />
              </span>
              <span className="import-unboxing__name">{dish.displayName}</span>
            </li>
          ))}
        </ul>
        <p
          className="import-unboxing__count"
          style={{ "--unbox-delay": `${dishes.length * UNBOX_STAGGER_MS}ms` } as CSSProperties}
        >
          {summary}
        </p>
      </section>
    </PixelModal>
  );
}
