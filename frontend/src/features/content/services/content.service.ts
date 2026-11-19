import { API_BASE_URL } from "../../../lib/api.ts";
import { supabase } from "../../../lib/supabase.ts";
import type {
  ContentItem,
  ContentItemFilters,
  CreateContentItemInput,
  UpdateContentItemInput,
} from "../types/content.types.ts";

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

const INSTAGRAM_URL_REGEX = /^https?:\/\/(www\.)?(instagram\.com|instagr\.am)\/[a-zA-Z0-9_\-./?=#&%+]+$/i;

export function isValidInstagramUrl(url: string | null | undefined): boolean {
  if (!url || !url.trim()) return false;
  return INSTAGRAM_URL_REGEX.test(url.trim());
}

export const contentService = {
  isValidInstagramUrl,

  async getContentItems(
    clientId: string,
    filters: ContentItemFilters = {}
  ): Promise<ContentItem[]> {
    const token = await getAccessToken();
    const params = new URLSearchParams();

    if (filters.content_type && filters.content_type !== "all") {
      params.set("content_type", filters.content_type);
    }
    if (filters.status && filters.status !== "all") {
      params.set("status", filters.status);
    }
    if (filters.month) {
      params.set("month", String(filters.month));
    }
    if (filters.year) {
      params.set("year", String(filters.year));
    }

    const query = params.toString() ? `?${params.toString()}` : "";
    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}/content-items${query}`,
      {
        headers: {
          Accept: "application/json",
          Authorization: `Bearer ${token}`,
        },
      }
    );

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(formatApiError(payload, "Failed to load content items."));
    }

    return (payload?.items || []) as ContentItem[];
  },

  async createContentItem(
    clientId: string,
    input: CreateContentItemInput
  ): Promise<ContentItem> {
    const token = await getAccessToken();

    const body = {
      platform: "instagram",
      ...input,
    };

    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}/content-items`,
      {
        method: "POST",
        headers: {
          Accept: "application/json",
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(body),
      }
    );

    const payload = await response.json().catch(() => null);
    if (!response.ok) {
      throw new Error(formatApiError(payload, "Failed to create content item."));
    }

    return payload as ContentItem;
  },

  async updateContentItem(
    clientId: string,
    itemId: string,
    input: UpdateContentItemInput
  ): Promise<ContentItem> {
    const token = await getAccessToken();

    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}/content-items/${encodeURIComponent(itemId)}`,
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
      throw new Error(formatApiError(payload, "Failed to update content item."));
    }

    return payload as ContentItem;
  },

  async deleteContentItem(
    clientId: string,
    itemId: string
  ): Promise<void> {
    const token = await getAccessToken();

    const response = await fetch(
      `${API_BASE_URL}/api/admin/clients/${encodeURIComponent(clientId)}/content-items/${encodeURIComponent(itemId)}`,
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
      throw new Error(formatApiError(payload, "Failed to delete content item."));
    }
  },
};
