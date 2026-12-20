import { apiClient } from "../../api/client";
import type { components } from "../../api/generated/schema";

/** One ledger, three caches: every catch refreshes all of them (Tech Packs T3B, T4C, T6A2). */
export const FISHING_STATS_QUERY_KEY = ["fishing-stats"] as const;
export const FISHING_SHOP_QUERY_KEY = ["fishing-shop"] as const;
export const PIXEL_STUDIO_MANIFEST_QUERY_KEY = ["pixel-studio-manifest"] as const;

export type FishingStatsView = components["schemas"]["FishingStatsView"];
export type WillyShopView = components["schemas"]["WillyShopView"];

export async function fetchFishingStats(): Promise<FishingStatsView> {
  const { data, error } = await apiClient.GET("/api/v1/fishing/stats");
  if (error || !data) throw new Error("fishing stats unavailable");
  return data;
}

export async function fetchWillyShop(): Promise<WillyShopView> {
  const { data, error } = await apiClient.GET("/api/v1/fishing/shop");
  if (error || !data) throw new Error("shop unavailable");
  return data;
}

export type PixelStudioManifestView = components["schemas"]["PixelStudioManifestView"];

/** Blueprint Studio sprites and every sticker with its unlocked state. */
export async function fetchPixelStudioManifest(): Promise<PixelStudioManifestView> {
  const { data, error } = await apiClient.GET("/api/v1/pixel-studio/manifest");
  if (error || !data) throw new Error("manifest unavailable");
  return data;
}
