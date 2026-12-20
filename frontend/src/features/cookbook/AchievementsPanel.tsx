import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router-dom";
import { GamePixelTooltip } from "../../components/ui/GamePixelTooltip";
import { ParchmentSkeleton } from "../../components/ui/ParchmentSkeleton";
import { useCopy, useLocale } from "../../i18n/locale";
import {
  GRAND_FINALE,
  achievementBadgeUrl,
  achievementHint,
  achievementStickerLabel,
  achievementTitle,
} from "../achievements/achievementArt";
import type { AchievementsView, AchievementView } from "../achievements/achievementStore";
import {
  fetchPixelStudioManifest,
  PIXEL_STUDIO_MANIFEST_QUERY_KEY,
} from "../fishing/fishingQueries";

const BLUEPRINT_LINK = "/create?mode=blueprint";

/**
 * Cookbook tab 3 (Tech Pack T7C): the achievement wall and the full
 * sticker cabinet (Willy's 4 badges + 6 achievement stickers).
 */
export function AchievementsPanel({ data }: { data: AchievementsView }) {
  const copy = useCopy();
  const locale = useLocale();
  const manifest = useQuery({
    queryKey: PIXEL_STUDIO_MANIFEST_QUERY_KEY,
    queryFn: fetchPixelStudioManifest,
    staleTime: 60_000,
    retry: false,
  });
  const stickers = manifest.data?.unlockedStickers ?? [];
  const ownedStickers = stickers.filter((sticker) => sticker.unlocked).length;
  const baseCount = data.achievements.filter((item) => item.id !== GRAND_FINALE && item.unlocked).length;
  const badgeCount = stickers.filter((item) => item.unlocked && item.id.startsWith("reward-")).length;
  const dateFormat = new Intl.DateTimeFormat(locale, { year: "numeric", month: "short", day: "numeric" });

  function earnedOn(item: AchievementView): string | null {
    if (!item.unlockedAt) return null;
    const date = new Date(item.unlockedAt);
    return Number.isNaN(date.getTime()) ? null : copy.achievementUnlockedOn.replace("{date}", dateFormat.format(date));
  }

  return (
    <div className="achievements-panel">
      <p className="achievements-stats">
        <span className="achievements-stat" data-testid="achievements-count">
          {copy.achievementsUnlockedStat} <strong>{data.unlockedCount} / {data.totalCount}</strong>
        </span>
        <span className="achievements-stat" data-testid="stickers-count">
          {copy.achievementsStickersStat}{" "}
          <strong>{manifest.data ? `${ownedStickers} / ${stickers.length}` : "—"}</strong>
        </span>
      </p>

      <section className="paper-panel achievement-wall" aria-labelledby="achievement-wall-title">
        <h2 id="achievement-wall-title">{copy.achievementsWallTitle}</h2>
        <ul className="achievement-wall__grid">
          {data.achievements.map((item) => {
            const finale = item.id === GRAND_FINALE;
            const title = achievementTitle(item, locale);
            const sticker = achievementStickerLabel(item, locale);
            const date = earnedOn(item);
            return (
              <li
                key={item.id}
                className={`achievement-card${item.unlocked ? " is-unlocked" : " is-locked"}${finale ? " achievement-card--finale" : ""}`}
                aria-label={`${title} · ${item.unlocked ? copy.achievementDone : copy.achievementLocked}`}
              >
                <img
                  className="achievement-card__badge"
                  src={achievementBadgeUrl(item.id)}
                  alt=""
                  width={48}
                  height={48}
                />
                <div className="achievement-card__body">
                  <strong className="achievement-card__title">{title}</strong>
                  {item.unlocked ? (
                    <span className="achievement-card__done">✓ {date ?? copy.achievementDone}</span>
                  ) : finale ? (
                    <strong className="achievement-card__progress">
                      {copy.achievementFinaleProgress.replace("{base}", String(baseCount))
                        .replace("{badges}", manifest.data ? String(badgeCount) : "—")}
                    </strong>
                  ) : (
                    <span className="achievement-card__hint">{achievementHint(item, locale)}</span>
                  )}
                  {finale && <span className="achievement-card__thanks">{copy.achievementFinaleThanks}</span>}
                  {item.rewardBonusTrialQuota > 0 && (
                    <span className="achievement-card__bonus">
                      {copy.achievementBonus.replace("{amount}", String(item.rewardBonusTrialQuota))}
                    </span>
                  )}
                  {item.unlocked && item.rewardStickerSpriteUrl && sticker && (
                    <span className="achievement-card__reward">
                      <img src={item.rewardStickerSpriteUrl} alt="" width={16} height={16} />
                      <span>{sticker}</span>
                      <Link to={BLUEPRINT_LINK}>{copy.achievementUseSticker}</Link>
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </section>

      <section className="paper-panel sticker-cabinet" aria-labelledby="sticker-cabinet-title">
        <h2 id="sticker-cabinet-title">{copy.achievementsStickerShelfTitle}</h2>
        {manifest.isLoading && <ParchmentSkeleton inline rows={1} />}
        {manifest.isError && <p className="status-banner status-error">{copy.achievementsLoadFailed}</p>}
        <ul className="sticker-cabinet__grid">
          {stickers.map((sticker) => {
            const name = locale === "zh-CN" ? sticker.labelZh : sticker.labelEn;
            const hint = locale === "zh-CN" ? sticker.unlockHintZh : sticker.unlockHintEn;
            return (
              <li
                key={sticker.id}
                className={`sticker-cabinet__item${sticker.unlocked ? " is-owned" : " is-locked"}`}
                data-sticker-id={sticker.id}
              >
                <GamePixelTooltip
                  title={name}
                  lines={[sticker.unlocked ? copy.achievementStickerOwned : hint]}
                >
                  {sticker.unlocked ? (
                    <Link className="sticker-cabinet__slot" to={BLUEPRINT_LINK} aria-label={name}>
                      <img src={sticker.spriteUrl} alt="" width={32} height={32} />
                    </Link>
                  ) : (
                    <span className="sticker-cabinet__slot" tabIndex={0} role="img" aria-label={`${name} · ${copy.achievementLocked}`}>
                      <img src={sticker.spriteUrl} alt="" width={32} height={32} />
                    </span>
                  )}
                </GamePixelTooltip>
              </li>
            );
          })}
        </ul>
      </section>
    </div>
  );
}
