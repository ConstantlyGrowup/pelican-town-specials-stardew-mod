import { useQuery } from "@tanstack/react-query";
import { ACHIEVEMENTS_QUERY_KEY, type AchievementsView } from "../achievements/achievementStore";
import { fetchTrialStatus, TRIAL_STATUS_QUERY } from "../settings/settingsQueries";
import { useCopy } from "../../i18n/locale";
import type { TrialUsageFact } from "./generationStore";

export type TrialUsageBadgeProps = {
  fact: TrialUsageFact | null | undefined;
};

function isValidRemaining(value: number): boolean {
  return Number.isFinite(value) && Number.isInteger(value) && value >= 0;
}

/**
 * A compact, non-interactive result fact. The store already validates the
 * persisted attempt, but the component keeps the same fail-closed boundary
 * when rendered directly or by a future caller.
 */
export function TrialUsageBadge({ fact }: TrialUsageBadgeProps) {
  if (!fact || !isValidRemaining(fact.remaining)) return null;
  return <TrialBalance snapshot={fact.remaining} />;
}

function TrialBalance({ snapshot }: { snapshot: number }) {
  const copy = useCopy();
  // The original attempt stays immutable. Only watch live quota after the
  // achievement watcher reports an extra credit that the snapshot may lack.
  const { data: wall } = useQuery<AchievementsView>({
    queryKey: ACHIEVEMENTS_QUERY_KEY,
    enabled: false,
  });
  const hasBonus = wall?.achievements.some((item) => item.unlocked && item.rewardBonusTrialQuota > 0);
  const { data: trial } = useQuery({
    queryKey: TRIAL_STATUS_QUERY,
    queryFn: fetchTrialStatus,
    enabled: Boolean(hasBonus),
    retry: false,
  });
  const remaining = String(
    hasBonus && trial && isValidRemaining(trial.remaining) ? trial.remaining : snapshot,
  );
  const visibleLabel = copy.trialUsageBadge.replace("{remaining}", remaining);
  const accessibleLabel = copy.trialUsageAriaLabel.replace(
    "{remaining}",
    remaining,
  );

  return (
    <div className="trial-usage-badge" role="status" aria-label={accessibleLabel}>
      <span className="trial-usage-badge__marker" aria-hidden="true">
        ✦
      </span>
      <span className="trial-usage-badge__label">{visibleLabel}</span>
    </div>
  );
}
