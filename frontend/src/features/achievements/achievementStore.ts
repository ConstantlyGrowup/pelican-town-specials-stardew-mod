import type { QueryClient } from "@tanstack/react-query";
import { apiClient } from "../../api/client";
import type { components } from "../../api/generated/schema";

/**
 * Exploration achievements (Tech Pack T7C): the shared `["achievements"]`
 * cache plus a tiny toast queue.
 *
 * The first snapshot the app sees is only the baseline, so achievements
 * unlocked in an earlier session (or quietly backfilled by the backend) never
 * flood the screen. Every later snapshot is diffed against it and each newly
 * unlocked achievement is queued for one toast.
 */
export type AchievementView = components["schemas"]["AchievementView"];
export type AchievementsView = components["schemas"]["AchievementsView"];

export const ACHIEVEMENTS_QUERY_KEY = ["achievements"] as const;

export async function fetchAchievements(): Promise<AchievementsView> {
  const { data, error } = await apiClient.GET("/api/v1/achievements");
  if (error || !data) throw new Error("achievements unavailable");
  return data;
}

/**
 * Ask the backend whether an action just earned something. Only refreshes a
 * cache somebody is watching (the toast host in the app shell or the
 * achievement tab), so it is free when nothing listens and never throws.
 */
export async function checkAchievements(queryClient: QueryClient): Promise<void> {
  try {
    await queryClient.refetchQueries({ queryKey: ACHIEVEMENTS_QUERY_KEY, type: "active" });
  } catch {
    // Achievements are a bonus layer: a failed check is simply skipped.
  }
}

type Listener = () => void;

let baseline: Set<string> | null = null;
let queue: AchievementView[] = [];
const listeners = new Set<Listener>();

function emit() {
  for (const listener of listeners) listener();
}

export function subscribeAchievementToasts(listener: Listener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getAchievementToasts(): AchievementView[] {
  return queue;
}

export function dismissAchievementToast(achievementId: string): void {
  const next = queue.filter((item) => item.id !== achievementId);
  if (next.length !== queue.length) {
    queue = next;
    emit();
  }
}

/** Feed a fresh snapshot; returns the achievements it newly unlocked. */
export function observeAchievements(view: AchievementsView): AchievementView[] {
  const unlocked = view.achievements.filter((item) => item.unlocked);
  if (baseline === null) {
    baseline = new Set(unlocked.map((item) => item.id));
    return [];
  }
  const known = baseline;
  const fresh = unlocked.filter((item) => !known.has(item.id));
  if (fresh.length === 0) return [];
  for (const item of fresh) known.add(item.id);
  queue = [...queue, ...fresh];
  emit();
  return fresh;
}

/** Test helper: forget the baseline and any queued toast. */
export function resetAchievementWatcher(): void {
  baseline = null;
  queue = [];
  emit();
}
