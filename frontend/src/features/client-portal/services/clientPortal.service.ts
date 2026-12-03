import { buildApiUrl } from "../../../lib/api.ts";
import { supabase } from "../../../lib/supabase.ts";
import type {
  ClientActivitiesResponse,
  ClientActivityItem,
  ClientCalendarEventItem,
  ClientCampaign,
  ClientDashboardData,
  ClientLeadsResponse,
  ClientReminderWithLead,
  ContentItem,
  CreateReminderInput,
  LeadActivityGroup,
  LeadDetailData,
  LeadReminder,
  LeadResponseValue,
  UpdateLeadInput,
} from "../types/clientPortal.types.ts";
import { groupActivitiesByLead } from "../utils/activityFormatter.ts";

async function authorizedFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const { data, error } = await supabase.auth.getSession();

  if (error) throw error;

  const accessToken = data.session?.access_token;
  if (!accessToken) {
    throw new Error("Your login session has expired. Please sign in again.");
  }

  const response = await fetch(buildApiUrl(path), {
    ...options,
    headers: {
      Accept: "application/json",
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

export function buildCampaignLeadsParams(
  filters: {
    search?: string;
    workflow_status?: string;
    response?: LeadResponseValue;
    page?: number;
    page_size?: number;
  } = {}
): URLSearchParams {
  const params = new URLSearchParams();

  if (filters.search?.trim()) {
    params.set("search", filters.search.trim());
  }

  if (filters.workflow_status && filters.workflow_status !== "all") {
    params.set("workflow_status", filters.workflow_status);
  }

  if (filters.response) {
    params.set("response", filters.response);
  }

  params.set("page", String(filters.page ?? 1));
  params.set("page_size", String(filters.page_size ?? 25));

  return params;
}

export const clientPortalService = {
  async getDashboard(): Promise<ClientDashboardData> {
    return authorizedFetch<ClientDashboardData>("/api/client-portal/dashboard");
  },

  async getCampaigns(): Promise<ClientCampaign[]> {
    const data = await authorizedFetch<{ campaigns: ClientCampaign[] }>(
      "/api/client-portal/campaigns"
    );
    return data.campaigns || [];
  },

  async getCampaignLeads(
    campaignId: string,
    filters: {
      search?: string;
      workflow_status?: string;
      response?: LeadResponseValue;
      page?: number;
      page_size?: number;
    } = {},
    options?: RequestInit
  ): Promise<ClientLeadsResponse> {
    const params = buildCampaignLeadsParams(filters);

    return authorizedFetch<ClientLeadsResponse>(
      `/api/client-portal/campaigns/${encodeURIComponent(campaignId)}/leads?${params.toString()}`,
      options
    );
  },

  async getLeadDetails(leadId: string): Promise<LeadDetailData> {
    return authorizedFetch<LeadDetailData>(
      `/api/client-portal/leads/${encodeURIComponent(leadId)}`
    );
  },

  async updateLead(
    leadId: string,
    payload: UpdateLeadInput
  ): Promise<void> {
    await authorizedFetch<{ message: string }>(
      `/api/client-portal/leads/${encodeURIComponent(leadId)}`,
      {
        method: "PATCH",
        body: JSON.stringify(payload),
      }
    );
  },

  async createReminder(
    leadId: string,
    payload: CreateReminderInput
  ): Promise<LeadReminder> {
    const data = await authorizedFetch<{ reminder: LeadReminder }>(
      `/api/client-portal/leads/${encodeURIComponent(leadId)}/reminders`,
      {
        method: "POST",
        body: JSON.stringify(payload),
      }
    );
    return data.reminder;
  },

  async updateReminderStatus(
    reminderId: string,
    status: "pending" | "completed" | "cancelled"
  ): Promise<void> {
    await authorizedFetch<{ message: string }>(
      `/api/client-portal/reminders/${encodeURIComponent(reminderId)}`,
      {
        method: "PATCH",
        body: JSON.stringify({ status }),
      }
    );
  },

  async getClientReminders(
    status = "pending",
    limit = 10
  ): Promise<ClientReminderWithLead[]> {
    const { data, error } = await supabase
      .from("reminders")
      .select(
        "id,lead_id,reminder_at,note,status,created_at,updated_at,leads(id,full_name,phone_number)"
      )
      .eq("status", status)
      .order("reminder_at", { ascending: true })
      .limit(limit);

    if (error) {
      console.error("Failed to fetch client reminders:", error);
      throw new Error(error.message || "Failed to load reminders.");
    }

    return (data || []) as unknown as ClientReminderWithLead[];
  },

  async getClientActivities(limit = 50): Promise<ClientActivityItem[]> {
    const data = await authorizedFetch<ClientActivitiesResponse>(
      `/api/client-portal/activities?limit=${limit}`
    );
    return data.activities || [];
  },

  async getClientLeadActivityGroups(limit = 100): Promise<LeadActivityGroup[]> {
    const data = await authorizedFetch<ClientActivitiesResponse>(
      `/api/client-portal/activities?limit=${limit}`
    );
    if (data.lead_groups && data.lead_groups.length > 0) {
      return data.lead_groups;
    }
    return groupActivitiesByLead(data.activities || []);
  },

  async getClientCalendarEvents(): Promise<ClientCalendarEventItem[]> {
    const data = await authorizedFetch<{ events: ClientCalendarEventItem[] }>(
      "/api/client-portal/calendar-events"
    );
    return data.events || [];
  },

  async getClientContentItems(
    filters: { content_type?: string; status?: string } = {}
  ): Promise<ContentItem[]> {
    const params = new URLSearchParams();
    if (filters.content_type && filters.content_type !== "all") {
      params.set("content_type", filters.content_type);
    }
    if (filters.status && filters.status !== "all") {
      params.set("status", filters.status);
    }
    const query = params.toString() ? `?${params.toString()}` : "";
    const data = await authorizedFetch<{ items: ContentItem[] }>(
      `/api/client-portal/content-items${query}`
    );
    return data.items || [];
  },
};

