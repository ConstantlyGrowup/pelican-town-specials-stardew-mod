import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useSyncExternalStore } from "react";
import { PROVIDER_SETTINGS_QUERY, TRIAL_STATUS_QUERY } from "../settings/settingsQueries";
import { PIXEL_STUDIO_MANIFEST_QUERY_KEY } from "../fishing/fishingQueries";
import {
  ACHIEVEMENTS_QUERY_KEY,
  checkAchievements,
  fetchAchievements,
  getAchievementToasts,
  observeAchievements,
  subscribeAchievementToasts,
  type AchievementView,
} from "./achievementStore";

/**
 * Keeps the achievement cache alive for the whole app and turns every newly
 * unlocked achievement into a queued toast (Tech Pack T7C). Mounted once, by
 * `AchievementToastHost` in the app shell.
 */
export function useAchievementWatcher(): AchievementView[] {
  const queryClient = useQueryClient();
  const query = useQuery({
    queryKey: ACHIEVEMENTS_QUERY_KEY,
    queryFn: fetchAchievements,
    staleTime: 30_000,
    refetchOnWindowFocus: false,
  });

  useEffect(() => {
    if (!query.data) return;
    const fresh = observeAchievements(query.data);
    if (fresh.some((item) => item.rewardBonusTrialQuota > 0)) {
      void queryClient.invalidateQueries({ queryKey: PROVIDER_SETTINGS_QUERY });
      void queryClient.invalidateQueries({ queryKey: TRIAL_STATUS_QUERY });
    }
    if (fresh.some((item) => item.rewardStickerId)) {
      // A reward sticker can be dragged onto a blueprint right away.
      void queryClient.invalidateQueries({ queryKey: PIXEL_STUDIO_MANIFEST_QUERY_KEY });
    }
  }, [query.data, queryClient]);

  return useSyncExternalStore(subscribeAchievementToasts, getAchievementToasts);
}

/** `checkAchievements()` bound to the app's query client, for success callbacks. */
export function useCheckAchievements(): () => Promise<void> {
  const queryClient = useQueryClient();
  return useCallback(() => checkAchievements(queryClient), [queryClient]);
}
