import { API_BASE_URL } from "../../../lib/api.ts";
import { supabase } from "../../../lib/supabase.ts";
import type { Campaign } from "../../campaigns/types/campaign.types.ts";

export type SyncTriggerType = "manual" | "scheduled" | "legacy";
export type SyncStatus = "running" | "success" | "failed";

export interface SyncLog {
  id: string;
  campaign_id: string;
  status: SyncStatus;
  trigger_type: SyncTriggerType;
  created_count: number;
  updated_count: number;
  error_message: string | null;
  started_at: string;
  completed_at: string | null;
}

export interface CampaignSyncHistory {
  campaign_id: string;
  campaign_name: string;
  logs: SyncLog[];
}

async function authorizedFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const { data, error } = await supabase.auth.getSession();

  if (error) throw error;

  const accessToken = data.session?.access_token;

  if (!accessToken) {
    throw new Error("Your login session has expired. Please log in again.");
  }

  const response = await fetch(`${API_BASE_URL}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      ...options.headers,
    },
  });

  const payload = await response.json().catch(() => null);

  if (!response.ok) {
    const detail =
      payload && typeof payload.detail === "string"
        ? payload.detail
        : `Request failed with status ${response.status}.`;
    throw new Error(detail);
  }

  return payload as T;
}

export interface SheetVerificationResult {
  success: boolean;
  spreadsheet_title: string;
  spreadsheet_id: string;
  service_account_email: string;
  worksheets: Array<{ title: string; gid: string; index: number }>;
  selected_worksheet: string;
  selected_gid: string;
  total_rows_including_header: number;
  headers: string[];
  sample_rows: unknown[][];
  valid_headers: boolean;
  missing_headers: string[];
}

export const syncService = {
  async getCampaignHistory(campaignId: string): Promise<CampaignSyncHistory> {
    return authorizedFetch<CampaignSyncHistory>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/sync-logs`
    );
  },

  async triggerManualSync(campaignId: string): Promise<Record<string, unknown>> {
    return authorizedFetch<Record<string, unknown>>(
      `/api/admin/campaigns/${encodeURIComponent(campaignId)}/sync`,
      { method: "POST" }
    );
  },

  async verifySpreadsheet(sheetUrl: string): Promise<SheetVerificationResult> {
    return authorizedFetch<SheetVerificationResult>(
      "/api/admin/campaigns/verify-sheet",
      {
        method: "POST",
        body: JSON.stringify({ sheet_url: sheetUrl }),
      }
    );
  },
};

export function getNextSyncAt(campaign: Campaign): Date | null {
  if (campaign.status !== "active") return null;

  const reference = campaign.last_synced_at
    ? new Date(campaign.last_synced_at)
    : new Date(campaign.created_at);

  if (Number.isNaN(reference.getTime())) return null;

  return new Date(
    reference.getTime() + campaign.sync_interval_minutes * 60_000
  );
}