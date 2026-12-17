import { useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { apiClient } from "../../api/client";
import type { components } from "../../api/generated/schema";
import coinUrl from "../../assets/fishing/coin-g.png";
import willyPortraitUrl from "../../assets/fishing/willy-portrait.png";
import { PixelModal } from "../../components/ui/PixelModal";
import { useCopy, useLocale } from "../../i18n/locale";
import { FISHING_SHOP_QUERY_KEY, FISHING_STATS_QUERY_KEY } from "../fishing/FishingWaitingSection";
import { useCheckAchievements } from "../achievements/useAchievementWatcher";

type WillyShopView = components["schemas"]["WillyShopView"];
type WillyShopItemView = components["schemas"]["WillyShopItemView"];

type Notice =
  | { tone: "ok"; stickerId: string }
  | { tone: "error"; key: "willyBuyFailed" | "willyNotEnoughGold" | "willyAlreadyOwned" };

const ERROR_KEYS: Record<string, "willyNotEnoughGold" | "willyAlreadyOwned"> = {
  PTS_FISHING_INSUFFICIENT_GOLD: "willyNotEnoughGold",
  PTS_FISHING_BADGE_ALREADY_OWNED: "willyAlreadyOwned",
};

type WillyShopModalProps = {
  shop: WillyShopView;
  onClose: () => void;
};

/** Willy's shop (Tech Pack T4C): trade fishing gold for dish badges. */
export function WillyShopModal({ shop, onClose }: WillyShopModalProps) {
  const copy = useCopy();
  const locale = useLocale();
  const queryClient = useQueryClient();
  const checkAchievements = useCheckAchievements();
  const [current, setCurrent] = useState(shop);
  const [buying, setBuying] = useState<string | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  // Follow a fresher shop snapshot from the parent (e.g. a refetch).
  const [seen, setSeen] = useState(shop);
  if (shop !== seen) {
    setSeen(shop);
    setCurrent(shop);
  }

  const name = (item: WillyShopItemView) => (locale === "zh-CN" ? item.labelZh : item.labelEn);
  const description = (item: WillyShopItemView) => (locale === "zh-CN" ? item.descriptionZh : item.descriptionEn);

  async function onBuy(item: WillyShopItemView) {
    setBuying(item.stickerId);
    setNotice(null);
    const { data, error } = await apiClient.POST("/api/v1/fishing/shop/purchase", {
      body: { stickerId: item.stickerId },
    });
    setBuying(null);
    if (error || !data) {
      const code = (error as { error?: { code?: string } } | undefined)?.error?.code ?? "";
      setNotice({ tone: "error", key: ERROR_KEYS[code] ?? "willyBuyFailed" });
      void queryClient.invalidateQueries({ queryKey: FISHING_SHOP_QUERY_KEY });
      return;
    }
    setCurrent(data.shop);
    setNotice({ tone: "ok", stickerId: item.stickerId });
    queryClient.setQueryData(FISHING_SHOP_QUERY_KEY, data.shop);
    queryClient.setQueryData(FISHING_STATS_QUERY_KEY, data.stats);
    // The new badge is a blueprint sticker right away.
    void queryClient.invalidateQueries({ queryKey: ["pixel-studio-manifest"] });
    void checkAchievements();
  }

  const bought = notice?.tone === "ok" ? current.items.find((item) => item.stickerId === notice.stickerId) : null;

  return (
    <PixelModal title={copy.willyShopTitle} onClose={onClose}>
      <div className="willy-shop">
        <div className="willy-shop__welcome">
          <img className="willy-portrait" src={willyPortraitUrl} alt={copy.willyPortraitAlt} width={64} height={64} />
          <p className="willy-shop__greeting">{copy.willyGreeting}</p>
          <p className="willy-wallet" aria-label={copy.willyWalletLabel} data-testid="willy-balance">
            <img src={coinUrl} alt="" width={12} height={12} />
            <strong>{current.goldBalance}G</strong>
          </p>
        </div>

        {bought && (
          <p className="status-banner status-success" role="status">
            {copy.willyBought.replace("{name}", name(bought))}
          </p>
        )}
        {notice?.tone === "error" && (
          <p className="status-banner status-error" role="alert">
            {copy[notice.key]}
          </p>
        )}

        <ul className="willy-shelf" aria-label={copy.willyShelfLabel}>
          {current.items.map((item) => {
            const missing = Math.max(item.priceGold - current.goldBalance, 0);
            return (
              <li key={item.stickerId} className={`willy-item${item.owned ? " is-owned" : ""}`}>
                <img className="willy-item__sprite" src={item.spriteUrl} alt="" width={48} height={48} />
                <div className="willy-item__text">
                  <strong>{name(item)}</strong>
                  <span>{description(item)}</span>
                </div>
                <span className="willy-item__price">
                  <img src={coinUrl} alt="" width={12} height={12} />
                  {item.priceGold}G
                </span>
                {item.owned ? (
                  <span className="willy-item__owned">{copy.willyOwned}</span>
                ) : (
                  <span className="willy-item__buy">
                    <button
                      type="button"
                      className="btn btn-primary btn-small"
                      disabled={!item.canAfford || buying !== null}
                      aria-label={copy.willyBuyLabel.replace("{name}", name(item)).replace("{price}", String(item.priceGold))}
                      onClick={() => void onBuy(item)}
                    >
                      {buying === item.stickerId ? copy.willyBuying : copy.willyBuy}
                    </button>
                    {!item.canAfford && (
                      <small className="hint">{copy.willyShortBy.replace("{gold}", String(missing))}</small>
                    )}
                  </span>
                )}
              </li>
            );
          })}
        </ul>
      </div>
    </PixelModal>
  );
}
