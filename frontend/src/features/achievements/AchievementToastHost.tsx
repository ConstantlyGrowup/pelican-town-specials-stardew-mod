import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useCopy, useLocale } from "../../i18n/locale";
import { achievementBadgeUrl, achievementStickerLabel, achievementTitle } from "./achievementArt";
import { dismissAchievementToast, type AchievementView } from "./achievementStore";
import { useAchievementWatcher } from "./useAchievementWatcher";

/** How long a toast stays up; hovering pauses the countdown. */
export const ACHIEVEMENT_TOAST_MS = 4200;
const EXIT_MS = 260;

/**
 * Steam × Stardew unlock toasts (Tech Pack T7C), bottom-right of the window,
 * one at a time from the queue. Clicking a toast opens the achievement wall.
 */
export function AchievementToastHost() {
  const copy = useCopy();
  const queue = useAchievementWatcher();
  const current = queue[0];

  return (
    <div className="achievement-toast-region" role="status" aria-live="polite" aria-label={copy.achievementsToastRegion}>
      {current && (
        <AchievementToast
          key={current.id}
          achievement={current}
          onDone={() => dismissAchievementToast(current.id)}
        />
      )}
    </div>
  );
}

function AchievementToast({ achievement, onDone }: { achievement: AchievementView; onDone: () => void }) {
  const copy = useCopy();
  const locale = useLocale();
  const navigate = useNavigate();
  const [paused, setPaused] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const remaining = useRef(ACHIEVEMENT_TOAST_MS);
  const title = achievementTitle(achievement, locale);
  const sticker = achievementStickerLabel(achievement, locale);

  useEffect(() => {
    if (paused || leaving) return;
    const started = Date.now();
    const timer = window.setTimeout(() => setLeaving(true), Math.max(remaining.current, 0));
    return () => {
      window.clearTimeout(timer);
      remaining.current -= Date.now() - started;
    };
  }, [paused, leaving]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(onDone, EXIT_MS);
    return () => window.clearTimeout(timer);
  }, [leaving, onDone]);

  function open() {
    onDone();
    navigate("/cookbook?tab=achievements");
  }

  return (
    <div
      className={`achievement-toast${leaving ? " is-leaving" : ""}`}
      data-achievement-id={achievement.id}
      onPointerEnter={() => setPaused(true)}
      onPointerLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <button
        type="button"
        className="achievement-toast__card"
        aria-label={copy.achievementToastOpen.replace("{name}", title)}
        onClick={open}
      >
        <img
          className="achievement-toast__badge"
          src={achievementBadgeUrl(achievement.id)}
          alt=""
          width={48}
          height={48}
        />
        <span className="achievement-toast__text">
          <span className="achievement-toast__kicker">{copy.achievementToastKicker}</span>
          <strong className="achievement-toast__title">{title}</strong>
          {achievement.rewardBonusTrialQuota > 0 && (
            <span className="achievement-toast__reward">
              {copy.achievementBonus.replace("{amount}", String(achievement.rewardBonusTrialQuota))}
            </span>
          )}
          {sticker && (
            <span className="achievement-toast__reward">
              {copy.achievementToastSticker.replace("{name}", sticker)}
            </span>
          )}
        </span>
      </button>
      <button
        type="button"
        className="achievement-toast__close"
        aria-label={copy.achievementToastDismiss}
        onClick={() => setLeaving(true)}
      >
        ×
      </button>
    </div>
  );
}
