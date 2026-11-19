import { API_BASE_URL } from "../../../lib/api.ts";
import { supabase } from "../../../lib/supabase.ts";
import type { ClientCalendarEventItem } from "../../client-portal/types/clientPortal.types.ts";

async function getAccessToken(): Promise<string> {
  const { data, error } = await supabase.auth.getSession();
  if (error) throw error;
  const token = data.session?.access_token;
  if (!token) {
    throw new Error("Your login session has expired. Please log in again.");
  }
  return token;
}

function formatApiError(payload: unknown, fallback: string): string {
  if (!payload) return fallback;
  if (typeof payload === "string") return payload;
  const p = payload as Record<string, unknown>;
  if (typeof p.detail === "string") return p.detail;
  if (Array.isArray(p.detail)) {
    return (
      p.detail
        .map((item: unknown) => {
          if (typeof item === "string") return item;
          if (item && typeof item === "object") {
            const errObj = item as Record<string, unknown>;
            const loc = Array.isArray(errObj.loc)
              ? errObj.loc.filter((segment: unknown) => segment !== "body").join(".")
              : "";
            const msg = (errObj.msg || errObj.message || JSON.stringify(errObj)) as string;
            return loc ? `${loc}: ${msg}` : msg;
          }
          return String(item);
        })
        .filter(Boolean)
        .join("; ") || fallback
    );
  }
  if (typeof p.message === "string") return p.message;
  return fallback;
}

export interface CreateCalendarEventInput {
  event_date: string;
  title: string;
  event_type?: string;
  description?: string;
  start_time?: string;
  end_time?: string;
}

export interface UpdateCalendarEventInput {
  event_date?: string;
  title?: string;
  event_type?: string;
  description?: string;
  start_time?: string;
  end_time?: string;
}

export interface CalendarImportPreviewRow {
  id?: string;
  row?: number;
  event_date: string;
  title: string;
  event_type: string;
  description: string | null;
  start_time: string | null;
  end_time: string | null;
  import_key: string;
  action: "insert" | "update" | "skip";
  reason: string;
  existing_id?: string;
  source_sheet?: string;
  source_cell?: string;
  confidence?: number;
  is_ambiguous?: boolean;
  ambiguity_options?: string[];
  included?: boolean;
}

export interface CalendarImportError {
  row?: number;
  source_sheet?: string;
  source_cell?: string;
  field: string;
  value: string;
  message: string;
}

export interface CalendarImportPreview {
  workbook_name: string;
  sheets_detected: string[];
  layouts_detected: Record<string, string>;
  total_dates_detected: number;
  total_activities_detected: number;
  to_insert_count: number;
  to_update_count: number;
  to_skip_count: number;
  ambiguous_count: number;
  invalid_count: number;
  items: CalendarImportPreviewRow[];
  to_insert: CalendarImportPreviewRow[];
  to_update: CalendarImportPreviewRow[];
  to_skip: CalendarImportPreviewRow[];
  errors: CalendarImportError[];
}

export interface ConfirmedCalendarImportItem {
  event_date: string;
  title: string;
  event_type?: string;
  description?: string | null;
  start_time?: string | null;
  end_time?: string | null;
  action: "insert" | "update" | "skip";
  included: boolean;
  existing_id?: string | null;
  source_sheet?: string | null;
  source_cell?: string | null;
}

export interface CalendarImportResult {
  message: string;
  inserted: number;
  updated: number;
  skipped: number;
  invalid: number;
  errors: CalendarImportError[];
}

export const calendarService = {
  async getAdminCalendarEvents(
    clientId: string,
    month?: number,
    year?: number
  ): Promise<ClientCalendarEventItem[]> {
    const token = await getAccessToken();
    const params = new URLSearchParams();
    if (month) params.set("month", String(month));
    if (year) params.set("year", String(year));

    const query = params.toString() ? `?${params.toString()}` : "";
    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}/calendar-events${query}`,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(formatApiError(payload, "Failed to load calendar events."));
    }

    return (payload?.events || []) as ClientCalendarEventItem[];
  },

  async createCalendarEvent(
    clientId: string,
    input: CreateCalendarEventInput
  ): Promise<ClientCalendarEventItem> {
    const token = await getAccessToken();

    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}/calendar-events`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(input),
      }
    );

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(formatApiError(payload, "Failed to create calendar event."));
    }

    return payload as ClientCalendarEventItem;
  },

  async updateCalendarEvent(
    clientId: string,
    eventId: string,
    input: UpdateCalendarEventInput
  ): Promise<ClientCalendarEventItem> {
    const token = await getAccessToken();

    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}/calendar-events/${encodeURIComponent(eventId)}`,
      {
        method: "PATCH",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(input),
      }
    );

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(formatApiError(payload, "Failed to update calendar event."));
    }

    return payload as ClientCalendarEventItem;
  },

  async deleteCalendarEvent(
    clientId: string,
    eventId: string
  ): Promise<void> {
    const token = await getAccessToken();

    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}/calendar-events/${encodeURIComponent(eventId)}`,
      {
        method: "DELETE",
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(formatApiError(payload, "Failed to delete calendar event."));
    }
  },

  async previewCalendarImport(
    clientId: string,
    file: File
  ): Promise<CalendarImportPreview> {
    const token = await getAccessToken();
    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}/calendar-events/preview-import`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      }
    );

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(formatApiError(payload, "Failed to preview Excel calendar import."));
    }

    return payload as CalendarImportPreview;
  },

  async executeConfirmedCalendarImport(
    clientId: string,
    items: ConfirmedCalendarImportItem[]
  ): Promise<CalendarImportResult> {
    const token = await getAccessToken();

    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}/calendar-events/import-confirmed`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ items }),
      }
    );

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(formatApiError(payload, "Failed to execute confirmed calendar import."));
    }

    return payload as CalendarImportResult;
  },

  async executeCalendarImport(
    clientId: string,
    file: File
  ): Promise<CalendarImportResult> {
    const token = await getAccessToken();
    const formData = new FormData();
    formData.append("file", file);

    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}/calendar-events/import`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        body: formData,
      }
    );

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(formatApiError(payload, "Failed to import Excel calendar events."));
    }

    return payload as CalendarImportResult;
  },
};
