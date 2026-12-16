import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link } from "react-router-dom";
import { apiClient } from "../../api/client";
import type { components } from "../../api/generated/schema";
import coinUrl from "../../assets/fishing/coin-g.png";
import willyPortraitUrl from "../../assets/fishing/willy-portrait.png";
import { useCopy, useLocale } from "../../i18n/locale";
import { FISHING_SHOP_QUERY_KEY } from "../fishing/FishingWaitingSection";
import { FISH_SPECIES } from "../fishing/fishingCatalog";
import { WillyShopModal } from "./WillyShopModal";
import { ParchmentSkeleton } from "../../components/ui/ParchmentSkeleton";

type WillyShopView = components["schemas"]["WillyShopView"];

/** Cookbook tab (Tech Pack T4C): the fish codex, owned dish badges and Willy's shop. */
export function FishingCodexPanel() {
  const copy = useCopy();
  const locale = useLocale();
  const [shopOpen, setShopOpen] = useState(false);

  const shop = useQuery({
    queryKey: FISHING_SHOP_QUERY_KEY,
    queryFn: async (): Promise<WillyShopView> => {
      const { data, error } = await apiClient.GET("/api/v1/fishing/shop");
      if (error || !data) throw new Error("shop unavailable");
      return data;
    },
  });

  if (shop.isLoading) {
    return <ParchmentSkeleton inline rows={4} />;
  }
  if (shop.isError || !shop.data) {
    return <p className="status-banner status-error">{copy.codexLoadFailed}</p>;
  }

  const data = shop.data;
  const counts = data.speciesCatchCounts as Record<string, number>;
  const caught = new Set<string>(data.caughtSpeciesIds);
  const owned = data.items.filter((item) => item.owned);
  const label = (item: { labelZh: string; labelEn: string }) => (locale === "zh-CN" ? item.labelZh : item.labelEn);
  const describe = (item: { descriptionZh: string; descriptionEn: string }) =>
    locale === "zh-CN" ? item.descriptionZh : item.descriptionEn;

  return (
    <div className="fishing-codex">
      <section className="paper-panel codex-summary" aria-label={copy.codexSummaryLabel}>
        <dl className="codex-summary__stats">
          <div>
            <dt>{copy.codexSpeciesLit}</dt>
            <dd>
              {caught.size} / {FISH_SPECIES.length}
            </dd>
          </div>
          <div>
            <dt>{copy.codexBadgesOwned}</dt>
            <dd>
              {owned.length} / {data.items.length}
            </dd>
          </div>
          <div>
            <dt>{copy.codexGoldBalance}</dt>
            <dd className="codex-summary__gold">
              <img src={coinUrl} alt="" width={12} height={12} />
              {data.goldBalance}G
            </dd>
          </div>
        </dl>
        <button type="button" className="btn btn-primary willy-entry" onClick={() => setShopOpen(true)}>
          <img className="willy-portrait" src={willyPortraitUrl} alt="" width={40} height={40} />
          <span>{copy.willyEnter}</span>
        </button>
      </section>

      <section className="paper-panel codex-badges" aria-labelledby="codex-badges-title">
        <h2 id="codex-badges-title">{copy.codexBadgesTitle}</h2>
        {owned.length === 0 ? (
          <div className="codex-badges__empty">
            <p>{copy.codexBadgesEmpty}</p>
            <button type="button" className="btn" onClick={() => setShopOpen(true)}>
              {copy.codexVisitShop}
            </button>
          </div>
        ) : (
          <ul className="codex-badges__list">
            {owned.map((item) => (
              <li key={item.stickerId} className="codex-badge">
                <img src={item.spriteUrl} alt="" width={48} height={48} />
                <div>
                  <strong>{label(item)}</strong>
                  <span>{describe(item)}</span>
                  <Link to="/create">{copy.codexUseInBlueprint}</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="paper-panel codex-fish" aria-labelledby="codex-fish-title">
        <h2 id="codex-fish-title">{copy.codexFishTitle}</h2>
        <ul className="codex-fish__grid">
          {FISH_SPECIES.map((species) => {
            const lit = caught.has(species.id);
            const name = copy.fishingSpeciesNames[species.id];
            return (
              <li
                key={species.id}
                className={`codex-fish__card${lit ? " is-caught" : " is-unknown"}`}
                aria-label={lit ? name : copy.codexUnknownFish}
              >
                <img src={species.sprite} alt="" width={64} height={64} />
                {lit ? (
                  <>
                    <strong>{name}</strong>
                    <span>{copy.codexCaughtCount.replace("{count}", String(counts[species.id] ?? 1))}</span>
                    <span>{copy.codexBasePrice.replace("{gold}", String(species.basePrice))}</span>
                    <small>{copy.codexFishNotes[species.id]}</small>
                  </>
                ) : (
                  <>
                    <strong>???</strong>
                    <small>{copy.codexUnknownHint}</small>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      </section>

      {shopOpen && <WillyShopModal shop={data} onClose={() => setShopOpen(false)} />}
    </div>
  );
}
