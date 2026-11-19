export type ContentItemStatus = "editing" | "review" | "approved" | "published";

export type ContentType = "reel" | "post";

export type ContentPlatform = "instagram";

export interface ContentItem {
  id: string;
  client_id: string;
  title: string;
  description: string | null;
  content_type: ContentType;
  platform: ContentPlatform;
  status: ContentItemStatus;
  scheduled_date: string | null;
  published_url: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
}

export interface CreateContentItemInput {
  title: string;
  description?: string | null;
  content_type: ContentType;
  platform?: ContentPlatform;
  status?: ContentItemStatus;
  scheduled_date?: string | null;
  published_url?: string | null;
}

export interface UpdateContentItemInput {
  title?: string;
  description?: string | null;
  content_type?: ContentType;
  platform?: ContentPlatform;
  status?: ContentItemStatus;
  scheduled_date?: string | null;
  published_url?: string | null;
}

export interface ContentItemFilters {
  content_type?: ContentType | "all";
  status?: ContentItemStatus | "all";
  month?: number;
  year?: number;
}
