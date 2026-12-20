import { Link } from "react-router-dom";
import coinUrl from "../../assets/fishing/coin-g.png";
import { GamePixelTooltip } from "../../components/ui/GamePixelTooltip";
import { useCopy, useLocale } from "../../i18n/locale";
import { FISH_SPECIES } from "../fishing/fishingCatalog";
import type { WillyShopView } from "../fishing/fishingQueries";

export function FishingCodexPanel({ data }: { data: WillyShopView }) {
  const copy = useCopy();
  const locale = useLocale();
  const counts = data.speciesCatchCounts as Record<string, number>;
  const caught = new Set<string>(data.caughtSpeciesIds);
  const owned = data.items.filter((item) => item.owned);
  const label = (item: { labelZh: string; labelEn: string }) => (locale === "zh-CN" ? item.labelZh : item.labelEn);
  const describe = (item: { descriptionZh: string; descriptionEn: string }) =>
    locale === "zh-CN" ? item.descriptionZh : item.descriptionEn;

  return (
    <div className="fishing-codex">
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
                <GamePixelTooltip
                  title={lit ? name : copy.codexUnknownFish}
                  lines={[lit ? copy.codexFishNotes[species.id] : copy.codexUnknownHint]}
                >
                  <span className="fish-specimen" tabIndex={0}>
                    <img src={species.sprite} alt="" width={64} height={64} />
                    <strong>{lit ? name : "???"}</strong>
                    {lit && <span>×{counts[species.id] ?? 1} · {species.basePrice}G</span>}
                  </span>
                </GamePixelTooltip>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="paper-panel codex-badges" aria-labelledby="codex-badges-title">
        <header className="codex-ledger">
          <h2 id="codex-badges-title">{copy.codexBadgesTitle}</h2>
          <span>{owned.length} / {data.items.length}</span>
          <span className="codex-summary__gold">
            <img src={coinUrl} alt={copy.codexGoldBalance} width={16} height={16} />
            {data.goldBalance}G
          </span>
        </header>
        {owned.length === 0 ? (
          <div className="codex-badges__empty">
            <p>{copy.codexBadgesEmpty}</p>
          </div>
        ) : (
          <ul className="codex-badges__list">
            {owned.map((item) => (
              <li key={item.stickerId} className="codex-badge">
                <img src={item.spriteUrl} alt="" width={48} height={48} />
                <div>
                  <strong>{label(item)}</strong>
                  <span>{describe(item)}</span>
                  <Link to="/create?mode=blueprint">{copy.codexUseInBlueprint}</Link>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}
