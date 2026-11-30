import type {
  ContentItem,
  ContentType,
  ContentItemStatus,
} from "../../content/types/content.types";

export type { ContentItem, ContentType, ContentItemStatus };

export type WorkflowStatus = "pending" | "followed_up" | "completed";

export type LeadResponseValue =
  | "not_contacted"
  | "interested"
  | "not_interested"
  | "call_back_required"
  | "no_response"
  | "invalid_contact"
  | "converted";

export const LEAD_RESPONSE_OPTIONS: { value: LeadResponseValue; label: string }[] = [
  { value: "not_contacted", label: "Not Contacted" },
  { value: "interested", label: "Interested" },
  { value: "not_interested", label: "Not Interested" },
  { value: "call_back_required", label: "Call Back Required" },
  { value: "no_response", label: "No Response" },
  { value: "invalid_contact", label: "Invalid Contact" },
  { value: "converted", label: "Converted" },
];

export const RESPONSE_LABEL_MAP: Record<LeadResponseValue, string> = {
  not_contacted: "Not Contacted",
  interested: "Interested",
  not_interested: "Not Interested",
  call_back_required: "Call Back Required",
  no_response: "No Response",
  invalid_contact: "Invalid Contact",
  converted: "Converted",
};

export interface ClientDashboardStats {
  total_campaigns: number;
  active_campaigns: number;
  completed_campaigns: number;
  total_leads: number;
  total_pending: number;
  total_followed_up: number;
  total_completed: number;
  new_leads: number;
  monthly_reels_commitment?: number;
  monthly_posts_commitment?: number;
  reels_published_this_month?: number;
  posts_published_this_month?: number;
  reels_total_this_month?: number;
  posts_total_this_month?: number;
  pending_reminders?: number;
  calendar_events?: number;
}

export interface ClientDashboardData {
  client_id: string;
  client_name: string;
  business_name?: string;
  logo_url?: string | null;
  joining_date?: string | null;
  stats: ClientDashboardStats;
}

export interface ClientActivityDetails {
  call_done_date?: string | null;
  call_done_date_formatted?: string | null;
  response?: string | null;
  workflow_status?: string | null;
  comments?: string | null;
  other_fields?: Record<string, string>;
}

export interface ClientActivityItem {
  id: string;
  lead_id: string;
  activity_type: string;
  description: string;
  created_by: string | null;
  created_at: string;
  lead_name?: string | null;
  activity_title?: string;
  human_summary?: string;
  details?: ClientActivityDetails;
  created_at_ist?: string;
}

export interface LeadFollowUpItem {
  id: string;
  sequence_number: number;
  activity_type: string;
  activity_title: string;
  created_at: string;
  created_at_ist: string;
  summary: string;
  call_done_date?: string | null;
  call_done_date_formatted?: string | null;
  response?: string | null;
  workflow_status?: string | null;
  comments?: string | null;
  other_fields?: Record<string, string>;
  description: string;
}

export interface LeadReminderItem {
  id: string;
  lead_id: string;
  reminder_at: string;
  reminder_at_ist: string;
  note?: string | null;
  status: "pending" | "completed" | "cancelled" | "overdue" | string;
  status_label: string;
  created_at: string;
  updated_at: string;
  is_completed: boolean;
  is_overdue?: boolean;
}

export interface LeadActivityGroup {
  lead_id: string;
  lead_name: string;
  phone_number?: string | null;
  campaign_id?: string | null;
  lead_created_at?: string | null;
  lead_created_at_formatted?: string | null;
  call_done_date?: string | null;
  call_done_date_formatted?: string | null;
  workflow_status?: string | null;
  workflow_status_label?: string | null;
  latest_response?: string | null;
  latest_response_label?: string | null;
  follow_up_count: number;
  latest_activity_date?: string | null;
  latest_activity_date_ist: string;
  activities: LeadFollowUpItem[];
  reminders: LeadReminderItem[];
  has_reminders: boolean;
  pending_reminders_count: number;
}

export interface ClientActivitiesResponse {
  lead_groups?: LeadActivityGroup[];
  activities: ClientActivityItem[];
}

export interface ClientCalendarEventItem {
  id: string;
  client_id: string;
  event_date: string;
  title: string;
  event_type: string;
  description: string | null;
  start_time: string | null;
  end_time: string | null;
  created_at: string;
}

export interface ClientReminderWithLead {
  id: string;
  lead_id: string;
  reminder_at: string;
  note: string | null;
  status: "pending" | "completed" | "cancelled";
  created_at: string;
  updated_at: string;
  leads?: {
    id: string;
    full_name: string | null;
    phone_number: string | null;
  } | null;
}

export interface CampaignLeadStats {
  total_leads: number;
  new_leads: number;
  pending: number;
  followed_up: number;
  completed: number;
}

export interface ClientCampaign {
  id: string;
  name: string;
  status: "active" | "completed";
  created_at: string;
  last_synced_at: string | null;
  lead_stats: CampaignLeadStats;
}

export interface ClientLead {
  id: string;
  campaign_id: string;
  full_name: string | null;
  phone_number: string | null;
  email: string | null;
  area: string | null;
  created_time: string | null;
  workflow_status: WorkflowStatus;
  call_done_date: string | null;
  response: LeadResponseValue | null;
  comments: string | null;
  reviewed_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface LeadActivity {
  id: string;
  activity_type: string;
  description: string;
  created_by: string | null;
  created_at: string;
  activity_title?: string;
  human_summary?: string;
  details?: ClientActivityDetails;
  created_at_ist?: string;
}

export interface LeadReminder {
  id: string;
  assigned_user: string | null;
  reminder_at: string;
  note: string | null;
  status: "pending" | "completed" | "cancelled";
  created_at: string;
  updated_at: string;
}

export interface LeadDetailData {
  lead: ClientLead;
  activities: LeadActivity[];
  reminders: LeadReminder[];
}

export interface ClientLeadsResponse {
  campaign: {
    id: string;
    client_id: string;
    name: string;
    status: string;
  };
  leads: ClientLead[];
  pagination: {
    page: number;
    page_size: number;
    total: number;
    total_pages: number;
  };
}

export interface UpdateLeadInput {
  workflow_status?: WorkflowStatus;
  call_done_date?: string | null;
  response?: LeadResponseValue | null;
  comments?: string | null;
  activity_type?: string;
}

export interface CreateReminderInput {
  reminder_at: string; // ISO 8601 with tz
  note?: string;
}

