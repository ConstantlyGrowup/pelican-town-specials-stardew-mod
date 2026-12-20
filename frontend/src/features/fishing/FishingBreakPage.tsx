import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import anglerPortraitUrl from "../../assets/fishing/angler-portrait.png";
import basketTrophyUrl from "../../assets/fishing/basket-trophy.png";
import coinUrl from "../../assets/fishing/coin-g.png";
import willyPortraitUrl from "../../assets/fishing/willy-portrait.png";
import { GamePixelTooltip } from "../../components/ui/GamePixelTooltip";
import { useCopy } from "../../i18n/locale";
import { WillyShopModal } from "../cookbook/WillyShopModal";
import { FishingStageCanvas } from "./FishingStageCanvas";
import { FISH_SPECIES, speciesById, type FishSpeciesId, type RewardStickerId } from "./fishingCatalog";
import type { Random } from "./fishingEngine";
import {
  FISHING_SHOP_QUERY_KEY,
  FISHING_STATS_QUERY_KEY,
  fetchFishingStats,
  fetchWillyShop,
} from "./fishingQueries";
import { liveRandom, useFishingSession } from "./useFishingSession";

/** How long a freshly lit codex cell glows. */
export const JUST_LIT_MS = 1800;

type FishingBreakPageProps = {
  /** Injected for tests; defaults to Math.random. */
  random?: Random;
};

/**
 * Fishing Break (Tech Pack T6A2): Abigail's riverside jetty as its own page.
 * One screen, three bands — a HUD with Abigail's mood and Willy's wallet, the
 * walnut-framed river (live from the first frame; click, Space or the button
 * casts), and today's basket beside a 4 × 2 mini codex. It shares the game and
 * the ledger with the Ask Gus waiting corner.
 */
export function FishingBreakPage({ random = liveRandom }: FishingBreakPageProps) {
  const copy = useCopy();
  const session = useFishingSession({ running: true, random, allowQuickCast: true });
  const { game, haul, saveFailed, lastUnlocked, castActive } = session;
  const [shopOpen, setShopOpen] = useState(false);
  const [justLit, setJustLit] = useState<FishSpeciesId | null>(null);

  const stats = useQuery({ queryKey: FISHING_STATS_QUERY_KEY, queryFn: fetchFishingStats });
  const shop = useQuery({ queryKey: FISHING_SHOP_QUERY_KEY, queryFn: fetchWillyShop });

  // A first-ever catch lights its codex cell with a short warm glow.
  const latest = haul.recentCatches[0];
  const litId = latest?.newlyLit ? latest.id : null;
  const litSpecies = latest?.newlyLit ? latest.speciesId : null;
  useEffect(() => {
    if (!litId || !litSpecies) {
      return;
    }
    setJustLit(litSpecies);
    const timer = window.setTimeout(() => setJustLit(null), JUST_LIT_MS);
    return () => window.clearTimeout(timer);
  }, [litId, litSpecies]);

  // Stats update the instant a catch is banked; the shop follows on refetch.
  const ledger = stats.data ?? shop.data;
  const caught = new Set<string>([...(shop.data?.caughtSpeciesIds ?? []), ...(stats.data?.caughtSpeciesIds ?? [])]);
  const counts: Record<string, number> = {
    ...(shop.data?.speciesCatchCounts as Record<string, number> | undefined),
    ...(stats.data?.speciesCatchCounts as Record<string, number> | undefined),
  };
  const goldBalance = shop.data?.goldBalance ?? stats.data?.goldBalance;
  const total = FISH_SPECIES.length;

  const fishName = (id: string) => copy.fishingSpeciesNames[id as FishSpeciesId] ?? id;
  const stickerList = (ids: string[]) =>
    ids
      .map((id) => copy.fishingRewardStickerNames[id as RewardStickerId] ?? id)
      .join(copy.fishingListSeparator);

  const outcome = game.phase === "CAUGHT" ? game.outcome : null;
  const settled = game.phase === "CAUGHT" || game.phase === "ESCAPED";

  return (
    <main className="fishing-lounge" data-phase={game.phase}>
      <header className="fishing-lounge__header">
        <div className="fishing-lounge__angler">
          <img
            className={`fishing-angler-portrait fishing-lounge__portrait${game.phase === "CAUGHT" ? " is-cheering" : ""}`}
            src={anglerPortraitUrl}
            alt={copy.fishingAnglerAlt}
            width={64}
            height={64}
          />
          <div className="fishing-lounge__title">
            <h1>{copy.fishingBreakTitle}</h1>
            <p className="fishing-lounge__mood" aria-live="polite" data-testid="fishing-mood">
              {copy.fishingBreakMood[game.phase]}
            </p>
          </div>
        </div>
        <div className="fishing-lounge__hud">
          <span
            className="fishing-lounge__chip"
            aria-label={copy.fishingBreakCodexAria
              .replace("{count}", String(caught.size))
              .replace("{total}", String(total))}
          >
            {copy.fishingBreakCodexChip.replace("{count}", String(caught.size)).replace("{total}", String(total))}
          </span>
          <span className="fishing-lounge__chip fishing-lounge__wallet" aria-label={copy.fishingBreakWalletAria} data-testid="fishing-wallet">
            <img src={coinUrl} alt="" width={16} height={16} />
            {goldBalance ?? "—"}G
          </span>
          <button
            type="button"
            className="btn btn-secondary fishing-lounge__shop"
            disabled={!shop.data}
            onClick={() => setShopOpen(true)}
          >
            <img className="willy-portrait" src={willyPortraitUrl} alt="" width={32} height={32} />
            <span>{copy.fishingBreakShop}</span>
          </button>
        </div>
      </header>

      <section className="fishing-lounge__stage-card" aria-label={copy.fishingBreakTitle}>
        <FishingStageCanvas session={session} label={copy.fishingBreakStageLabel} variant="hero" />
        <div className="fishing-lounge__controls">
          <div className="fishing-lounge__status" aria-live="polite">
            {outcome && (
              <p className="fishing-lounge__result" data-testid="fishing-result">
                <img src={speciesById(outcome.speciesId)?.sprite} alt="" width={24} height={24} />
                <strong>{fishName(outcome.speciesId)}</strong>
                <span>+{outcome.goldEarned}G</span>
                {outcome.perfect && <strong className="fishing-perfect">{copy.fishingPerfect}</strong>}
                {outcome.treasureGold > 0 && (
                  <span className="fishing-treasure">
                    {copy.fishingTreasure.replace("{gold}", String(outcome.treasureGold))}
                  </span>
                )}
              </p>
            )}
            {outcome && lastUnlocked.length > 0 && (
              <p className="fishing-unlock">
                {copy.fishingBreakNewSticker.replace("{stickers}", stickerList(lastUnlocked))}
              </p>
            )}
            {game.phase === "ESCAPED" && (
              <p className="fishing-lounge__sigh">
                {game.escapeReason === "missed-bite" ? copy.fishingMissedBite : copy.fishingEscaped}
              </p>
            )}
            {castActive && <p className="fishing-lounge__keys">{copy.fishingBreakControlsHint}</p>}
            {saveFailed && <p className="hint">{copy.fishingBreakSaveFailed}</p>}
          </div>
          {!castActive && (
            <button className="btn btn-primary fishing-lounge__cast" type="button" onClick={session.cast}>
              {settled ? copy.fishingCastAgain : copy.fishingBreakCast}
            </button>
          )}
        </div>
      </section>

      <div className="fishing-lounge__dock">
        <section className="fishing-basket-card" aria-labelledby="fishing-basket-title">
          <div className="fishing-lounge__card-head">
            <h2 id="fishing-basket-title">{copy.fishingBasketTitle}</h2>
            <span className="fishing-lounge__pill" data-testid="fishing-basket-stat">
              {copy.fishingBasketStat
                .replace("{count}", String(haul.fishCaught))
                .replace("{gold}", String(haul.gold))}
            </span>
          </div>
          {haul.recentCatches.length === 0 ? (
            <div className="fishing-basket-card__empty">
              <img src={basketTrophyUrl} alt="" width={32} height={32} />
              <p>{copy.fishingBasketEmpty}</p>
            </div>
          ) : (
            <ul className="fishing-basket-card__list" data-testid="fishing-basket">
              {haul.recentCatches.map((entry, index) => (
                <li
                  key={entry.id}
                  className={`fishing-basket-card__catch${index === 0 ? " is-newest" : ""}`}
                  aria-label={copy.fishingBasketCatchAria
                    .replace("{fish}", fishName(entry.speciesId))
                    .replace("{gold}", String(entry.goldEarned))}
                >
                  <img src={speciesById(entry.speciesId)?.sprite} alt="" width={24} height={24} />
                  <span>{fishName(entry.speciesId)}</span>
                  <strong>+{entry.goldEarned}G</strong>
                  {entry.perfect && <span className="fishing-basket-card__star" aria-hidden="true">★</span>}
                </li>
              ))}
            </ul>
          )}
          <p className="fishing-basket-card__lifetime">
            {copy.fishingBasketLifetime.replace("{count}", String(ledger?.totalFishCaught ?? 0))}
          </p>
        </section>

        <section className="fishing-mini-codex" aria-labelledby="fishing-mini-codex-title">
          <div className="fishing-lounge__card-head">
            <h2 id="fishing-mini-codex-title">{copy.fishingMiniCodexTitle}</h2>
            <Link to="/cookbook?tab=fishing">{copy.fishingMiniCodexFull}</Link>
          </div>
          <ul className="fishing-mini-codex__grid">
            {FISH_SPECIES.map((species) => {
              const lit = caught.has(species.id);
              const name = fishName(species.id);
              return (
                <li
                  key={species.id}
                  className={`fishing-mini-codex__cell${lit ? " is-caught" : " is-unknown"}${justLit === species.id ? " is-just-lit" : ""}`}
                  data-species={species.id}
                >
                  <GamePixelTooltip
                    title={lit ? name : "???"}
                    lines={
                      lit
                        ? [copy.codexBasePrice.replace("{gold}", String(species.basePrice)), copy.codexFishNotes[species.id]]
                        : [copy.codexUnknownHint]
                    }
                  >
                    <button type="button" aria-label={lit ? name : copy.codexUnknownFish}>
                      <img src={species.sprite} alt="" width={36} height={36} />
                      <span className="fishing-mini-codex__name">{lit ? name : "???"}</span>
                      {lit && <span className="fishing-mini-codex__count">×{counts[species.id] ?? 1}</span>}
                    </button>
                  </GamePixelTooltip>
                </li>
              );
            })}
          </ul>
        </section>
      </div>

      {shopOpen && shop.data && <WillyShopModal shop={shop.data} onClose={() => setShopOpen(false)} />}
    </main>
  );
}
