import { apiClient } from "../../api/client";

export const PROVIDER_SETTINGS_QUERY = ["settings", "provider"] as const;
export const TRIAL_STATUS_QUERY = ["trial"] as const;

export async function fetchTrialStatus() {
  const { data, error } = await apiClient.GET("/api/v1/settings/provider/trial");
  if (error || !data) throw new Error("trial status load failed");
  return data;
}
