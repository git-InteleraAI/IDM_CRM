/**
 * Activity formatting and translation utilities for Client Portal.
 * Translates technical database field names, internal activity types, and timestamps
 * into clean, client-friendly representations.
 */

import type {
  ClientActivityDetails,
  ClientActivityItem,
  LeadActivityGroup,
  LeadFollowUpItem,
  LeadReminderItem,
} from "../types/clientPortal.types.ts";

export const ACTIVITY_TYPE_TITLES: Record<string, string> = {
  call_logged: "Call date updated",
  call_follow_up: "Call follow-up recorded",
  status_change: "Lead status updated",
  client_update: "Lead information updated",
};

export const VALUE_TRANSLATIONS: Record<string, string> = {
  no_response: "No response",
  not_contacted: "Not contacted",
  pending: "Pending",
  followed_up: "Followed up",
  converted: "Converted",
  completed: "Completed",
  interested: "Interested",
  call_back_required: "Call back required",
  not_interested: "Not interested",
  invalid_contact: "Invalid contact",
  none: "None",
  cleared: "None",
};

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

/**
 * Resolves a client-facing human-readable title for an activity type.
 */
export function resolveActivityTitle(type?: string | null): string {
  if (!type || !type.trim()) {
    return "Activity recorded";
  }

  const clean = type.trim().toLowerCase();
  if (ACTIVITY_TYPE_TITLES[clean]) {
    return ACTIVITY_TYPE_TITLES[clean];
  }

  // Safe fallback: format snake_case or kebab-case into Title Case
  const words = clean.replace(/[_-]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "Activity recorded";

  return words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Translates technical status and response values into client-friendly labels.
 */
export function translateActivityValue(val?: string | null): string {
  if (val === null || val === undefined) {
    return "None";
  }

  const clean = String(val).trim().toLowerCase();
  if (VALUE_TRANSLATIONS[clean]) {
    return VALUE_TRANSLATIONS[clean];
  }

  const words = clean.replace(/[_-]/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) return "None";

  return words
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(" ");
}

/**
 * Formats a date string ('YYYY-MM-DD') into readable '30 November 2026'.
 * Avoids timezone drift on pure date strings.
 */
export function formatReadableCallDate(dateStr?: string | null): string | null {
  if (!dateStr || typeof dateStr !== "string") return null;
  const trimmed = dateStr.trim();
  if (!trimmed || trimmed.toLowerCase() === "none" || trimmed.toLowerCase() === "cleared") {
    return null;
  }

  const match = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(trimmed);
  if (!match) return trimmed;

  const year = match[1];
  const monthIdx = Number.parseInt(match[2], 10) - 1;
  const day = Number.parseInt(match[3], 10);

  if (monthIdx >= 0 && monthIdx < 12) {
    return `${day} ${MONTH_NAMES[monthIdx]} ${year}`;
  }

  return trimmed;
}

/**
 * Sanitizes lead names. Rejects null, undefined, empty, whitespace, or literal field names like
 * "full_name", "lead_name", "name", "unnamed lead", "null", "undefined", "none".
 * Returns the real name or "Name unavailable".
 */
export function sanitizeLeadName(name?: string | null): string {
  if (name === null || name === undefined) {
    return "Name unavailable";
  }
  const clean = String(name).trim();
  if (
    !clean ||
    ["full_name", "lead_name", "name", "unnamed lead", "null", "undefined", "none"].includes(
      clean.toLowerCase()
    )
  ) {
    return "Name unavailable";
  }
  return clean;
}

/**
 * Sanitizes phone numbers. Rejects null, undefined, empty, whitespace, or literal field names like
 * "phone_number", "phone", "mobile", "contact", "null", "undefined", "none".
 * Returns the sanitized phone string or null.
 */
export function sanitizePhoneNumber(phone?: string | null): string | null {
  if (phone === null || phone === undefined) {
    return null;
  }
  const clean = String(phone).trim();
  if (
    !clean ||
    ["phone_number", "phone", "mobile", "contact", "null", "undefined", "none"].includes(
      clean.toLowerCase()
    )
  ) {
    return null;
  }
  return clean;
}

/**
 * Checks whether a follow-up item's summary text is redundant with its structured badges.
 * When an activity is a call_follow_up and its summary merely repeats the response/status/call date/notes,
 * this function returns true so the duplicate narrative sentence can be suppressed in the UI.
 */
export function isRedundantFollowUpSummary(followUp: LeadFollowUpItem): boolean {
  if (followUp.activity_type !== "call_follow_up") return false;
  if (!followUp.summary || !followUp.summary.trim()) return true;
  const clean = followUp.summary.trim();
  if (
    clean === "Call follow-up details updated" ||
    clean === "Call follow-up recorded" ||
    clean === "Notes recorded." ||
    /^(?:(?:Response:\s*[^.]+|Status:\s*[^.]+|Call date:\s*[^.]+)(?:\.\s*|$)|Notes recorded\.?\s*)+$/i.test(clean)
  ) {
    return true;
  }
  return false;
}

const IST_DATE_TIME_FORMATTER = new Intl.DateTimeFormat("en-US", {
  timeZone: "Asia/Kolkata",
  day: "numeric",
  month: "long",
  year: "numeric",
  hour: "numeric",
  minute: "2-digit",
  hour12: true,
});

/**
 * Formats an ISO datetime string into Indian Standard Time (Asia/Kolkata).
 * Format: "30 November 2026, 4:25 PM"
 */
export function formatISTDateTime(isoString?: string | null): string {
  if (!isoString) return "—";
  try {
    const d = new Date(isoString);
    if (Number.isNaN(d.getTime())) {
      return String(isoString);
    }

    const parts = IST_DATE_TIME_FORMATTER.formatToParts(d);
    const map: Record<string, string> = {};
    for (const p of parts) {
      map[p.type] = p.value;
    }

    const day = map.day || "";
    const month = map.month || "";
    const year = map.year || "";
    const hour = map.hour || "";
    const minute = map.minute || "";
    const dayPeriod = map.dayPeriod ? map.dayPeriod.toUpperCase() : "";

    return `${day} ${month} ${year}, ${hour}:${minute} ${dayPeriod}`.trim();
  } catch {
    return String(isoString);
  }
}

export interface ParsedActivityDescription {
  callDoneDate: string | null;
  callDoneDateFormatted: string | null;
  response: string | null;
  workflowStatus: string | null;
  comments: string | null;
  otherFields: Array<{ label: string; value: string }>;
  rawText: string;
}

/**
 * Parses raw description strings (key-value pairs, legacy free-text, JSON) into structured data.
 */
export function parseActivityDescription(rawDesc?: string | null): ParsedActivityDescription {
  const result: ParsedActivityDescription = {
    callDoneDate: null,
    callDoneDateFormatted: null,
    response: null,
    workflowStatus: null,
    comments: null,
    otherFields: [],
    rawText: rawDesc || "",
  };

  if (!rawDesc || !rawDesc.trim()) {
    return result;
  }

  const desc = rawDesc.trim();

  // Match segments like "key: value" separated by semicolons or newlines
  const regex = /(?:^|;\s*|\n)([a-zA-Z0-9_]+)\s*:\s*([^;]+)/g;
  let match: RegExpExecArray | null;
  let hasMatches = false;

  while ((match = regex.exec(desc)) !== null) {
    hasMatches = true;
    const key = match[1].trim().toLowerCase();
    const val = match[2].trim();

    if (key === "call_done_date") {
      if (val.toLowerCase() !== "none" && val.toLowerCase() !== "cleared") {
        result.callDoneDate = val;
        result.callDoneDateFormatted = formatReadableCallDate(val);
      }
    } else if (key === "response") {
      result.response = translateActivityValue(val);
    } else if (key === "workflow_status") {
      result.workflowStatus = translateActivityValue(val);
    } else if (key === "comments" || key === "comment" || key === "notes" || key === "note") {
      result.comments = val;
    } else {
      const cleanLabel = key
        .replace(/[_-]/g, " ")
        .split(/\s+/)
        .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
        .join(" ");
      result.otherFields.push({
        label: cleanLabel,
        value: translateActivityValue(val),
      });
    }
  }

  // If no standard key-value matches, attempt semantic extraction
  if (!hasMatches) {
    if (/workflow_status:\s*completed/i.test(desc)) {
      result.workflowStatus = "Completed";
    } else if (/workflow_status:\s*followed_up/i.test(desc)) {
      result.workflowStatus = "Followed up";
    } else if (/workflow_status:\s*pending/i.test(desc)) {
      result.workflowStatus = "Pending";
    }

    if (/response:\s*no_response/i.test(desc)) {
      result.response = "No response";
    } else if (/response:\s*converted/i.test(desc)) {
      result.response = "Converted";
    } else if (/response:\s*interested/i.test(desc)) {
      result.response = "Interested";
    } else if (/response:\s*not_contacted/i.test(desc)) {
      result.response = "Not contacted";
    }

    const dateMatch = /call_done_date\s*(?:to|:)?\s*(\d{4}-\d{2}-\d{2})/i.exec(desc);
    if (dateMatch) {
      result.callDoneDate = dateMatch[1];
      result.callDoneDateFormatted = formatReadableCallDate(dateMatch[1]);
    }
  }

  return result;
}

/**
 * Builds a clear, client-friendly human summary for an activity.
 */
export function buildActivitySummary(
  activityType?: string | null,
  parsed?: ParsedActivityDescription
): string {
  const type = (activityType || "").trim().toLowerCase();
  const p = parsed || parseActivityDescription("");

  if (type === "call_follow_up") {
    const parts: string[] = [];
    if (p.response) parts.push(`Response: ${p.response}`);
    if (p.workflowStatus) parts.push(`Status: ${p.workflowStatus}`);
    if (p.callDoneDateFormatted) parts.push(`Call date: ${p.callDoneDateFormatted}`);

    let summary = parts.length > 0 ? parts.join(". ") : "Call follow-up recorded";
    if (p.comments) {
      summary += ". Notes recorded.";
    }
    return summary;
  }

  if (type === "call_logged") {
    if (p.callDoneDateFormatted) {
      return `Call date set to ${p.callDoneDateFormatted}`;
    }
    return "Call date updated";
  }

  if (type === "status_change") {
    if (p.workflowStatus) {
      return `Lead status updated to ${p.workflowStatus}`;
    }
    return "Lead status updated";
  }

  if (type === "client_update") {
    if (p.comments) {
      return "Lead notes and details updated";
    }
    if (p.otherFields.length > 0) {
      const fieldNames = p.otherFields.map((f) => f.label).join(", ");
      return `Lead details updated: ${fieldNames}`;
    }
    return "Lead information updated";
  }

  // Fallbacks if parsed attributes exist
  if (p.workflowStatus) {
    return `Lead status set to ${p.workflowStatus}`;
  }
  if (p.response) {
    return `Response recorded: ${p.response}`;
  }
  if (p.callDoneDateFormatted) {
    return `Call date recorded for ${p.callDoneDateFormatted}`;
  }

  // Fallback: sanitize raw description
  return formatActivityDescription(p.rawText);
}

export interface ActivityBadgeStyle {
  bg: string;
  text: string;
  border: string;
  dot: string;
}

export function getActivityBadgeStyle(type?: string | null): ActivityBadgeStyle {
  const clean = (type || "").toLowerCase();

  if (clean.includes("call") || clean.includes("phone")) {
    return {
      bg: "bg-emerald-50",
      text: "text-emerald-700",
      border: "border-emerald-200",
      dot: "bg-emerald-500",
    };
  }
  if (clean.includes("follow") || clean.includes("response")) {
    return {
      bg: "bg-blue-50",
      text: "text-blue-700",
      border: "border-blue-200",
      dot: "bg-blue-500",
    };
  }
  if (clean.includes("status")) {
    return {
      bg: "bg-purple-50",
      text: "text-purple-700",
      border: "border-purple-200",
      dot: "bg-purple-500",
    };
  }
  return {
    bg: "bg-slate-50",
    text: "text-slate-700",
    border: "border-slate-200",
    dot: "bg-slate-500",
  };
}

export interface FormattedActivityItem {
  id: string;
  title: string;
  leadName: string;
  createdAtIst: string;
  summary: string;
  callDoneDate: string | null;
  callDoneDateFormatted: string | null;
  response: string | null;
  workflowStatus: string | null;
  comments: string | null;
  otherFields: Array<{ label: string; value: string }>;
  badge: ActivityBadgeStyle;
}

/**
 * Transforms an activity item into a fully human-readable timeline view model.
 * Prioritizes backend-enriched fields when present, and seamlessly parses raw descriptions as fallback.
 */
export function formatActivityItem(item: {
  id: string;
  activity_type: string;
  description: string;
  created_at: string;
  lead_name?: string | null;
  activity_title?: string;
  human_summary?: string;
  details?: ClientActivityDetails;
  created_at_ist?: string;
}): FormattedActivityItem {
  const title = item.activity_title || resolveActivityTitle(item.activity_type);
  const createdAtIst = item.created_at_ist || formatISTDateTime(item.created_at);
  const leadName = item.lead_name && item.lead_name.trim() ? item.lead_name.trim() : "Lead";
  const badge = getActivityBadgeStyle(item.activity_type);

  // Parse details from backend or description
  let parsed: ParsedActivityDescription;
  if (item.details) {
    const otherArr: Array<{ label: string; value: string }> = [];
    if (item.details.other_fields) {
      for (const [k, v] of Object.entries(item.details.other_fields)) {
        otherArr.push({ label: k, value: v });
      }
    }
    parsed = {
      callDoneDate: item.details.call_done_date || null,
      callDoneDateFormatted:
        item.details.call_done_date_formatted ||
        formatReadableCallDate(item.details.call_done_date),
      response: item.details.response || null,
      workflowStatus: item.details.workflow_status || null,
      comments: item.details.comments || null,
      otherFields: otherArr,
      rawText: item.description,
    };
  } else {
    parsed = parseActivityDescription(item.description);
  }

  const summary = item.human_summary || buildActivitySummary(item.activity_type, parsed);

  return {
    id: item.id,
    title,
    leadName,
    createdAtIst,
    summary,
    callDoneDate: parsed.callDoneDate,
    callDoneDateFormatted: parsed.callDoneDateFormatted,
    response: parsed.response,
    workflowStatus: parsed.workflowStatus,
    comments: parsed.comments,
    otherFields: parsed.otherFields,
    badge,
  };
}

/**
 * Formats raw system and database activity strings into clean, human-readable SaaS descriptions.
 * Retained for backwards compatibility with existing callers and tests.
 */
export function formatActivityDescription(rawDesc: string | null | undefined): string {
  if (!rawDesc || !rawDesc.trim()) {
    return "Activity recorded";
  }

  const str = rawDesc.trim();

  // 1. Workflow status transitions
  if (/workflow_status:\s*completed/i.test(str)) {
    return "Lead marked as Completed";
  }
  if (/workflow_status:\s*followed_up/i.test(str)) {
    return "Lead status changed to Followed Up";
  }
  if (/workflow_status:\s*pending/i.test(str)) {
    return "Lead status set to Pending";
  }

  // 2. Lead response changes
  if (/response:\s*converted/i.test(str)) {
    return "Lead successfully Converted";
  }
  if (/response:\s*interested/i.test(str)) {
    return "Lead marked as Interested";
  }
  if (/response:\s*call_back_required/i.test(str)) {
    return "Call Back Requested by lead";
  }
  if (/response:\s*not_interested/i.test(str)) {
    return "Lead marked as Not Interested";
  }
  if (/response:\s*no_response/i.test(str)) {
    return "Recorded No Response from lead";
  }
  if (/response:\s*invalid_contact/i.test(str)) {
    return "Marked as Invalid Contact number";
  }

  // 3. Call date updates
  if (/call_done_date/i.test(str)) {
    return "Call date recorded";
  }

  // 4. Follow-up / reminders
  if (/reminder/i.test(str) || /follow[- ]?up/i.test(str)) {
    return "Follow-up scheduled";
  }

  // 5. Campaign lead sync
  if (/sync/i.test(str) && /lead/i.test(str)) {
    return "New campaign leads synchronized";
  }

  // 6. Comments update
  if (/comment/i.test(str) || /note/i.test(str)) {
    return "Lead notes updated";
  }

  // Fallback: Clean up any technical snake_case or JSON formatting
  return str
    .replace(/[_{}"[\]]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/**
 * Groups flat activity and reminder items by unique lead_id.
 * Each lead appears only once, with its follow-up activities and reminders grouped beneath it.
 * Strictly uses lead_id (never lead name) to guarantee correct tenant and entity isolation.
 */
export function groupActivitiesByLead(
  activities: ClientActivityItem[],
  leadsInfo?: Record<string, Partial<LeadActivityGroup>>,
  reminders?: LeadReminderItem[]
): LeadActivityGroup[] {
  // Map activities by lead_id
  const activitiesByLead = new Map<string, ClientActivityItem[]>();
  for (const act of activities) {
    if (!act.lead_id) continue;
    const existing = activitiesByLead.get(act.lead_id) || [];
    existing.push(act);
    activitiesByLead.set(act.lead_id, existing);
  }

  // Map reminders by lead_id
  const remindersByLead = new Map<string, LeadReminderItem[]>();
  if (reminders) {
    for (const rem of reminders) {
      if (!rem.lead_id) continue;
      const existing = remindersByLead.get(rem.lead_id) || [];
      existing.push(rem);
      remindersByLead.set(rem.lead_id, existing);
    }
  }

  // Collect all unique lead_ids from activities, reminders, and leadsInfo
  const allLeadIds = new Set<string>([
    ...activitiesByLead.keys(),
    ...remindersByLead.keys(),
    ...(leadsInfo ? Object.keys(leadsInfo) : []),
  ]);

  const groups: LeadActivityGroup[] = [];

  for (const leadId of allLeadIds) {
    const rawActs = activitiesByLead.get(leadId) || [];
    const rawRems = remindersByLead.get(leadId) || [];
    const info = leadsInfo?.[leadId] || {};

    // Sort activities chronologically (oldest first) to assign sequence numbers (1, 2, 3...)
    const sortedActs = [...rawActs].sort((a, b) => {
      const timeA = a.created_at ? new Date(a.created_at).getTime() : 0;
      const timeB = b.created_at ? new Date(b.created_at).getTime() : 0;
      return timeA - timeB;
    });

    const followUps: LeadFollowUpItem[] = sortedActs.map((act, index) => {
      const parsed = parseActivityDescription(act.description);
      const title = act.activity_title || resolveActivityTitle(act.activity_type);
      const createdAtIst = act.created_at_ist || formatISTDateTime(act.created_at);
      const summary = act.human_summary || buildActivitySummary(act.activity_type, parsed);

      const otherMap: Record<string, string> = {};
      for (const field of parsed.otherFields) {
        otherMap[field.label] = field.value;
      }

      return {
        id: act.id,
        sequence_number: index + 1,
        activity_type: act.activity_type,
        activity_title: title,
        created_at: act.created_at,
        created_at_ist: createdAtIst,
        summary,
        call_done_date: parsed.callDoneDate,
        call_done_date_formatted: parsed.callDoneDateFormatted,
        response: parsed.response,
        workflow_status: parsed.workflowStatus,
        comments: parsed.comments,
        other_fields: otherMap,
        description: act.description,
      };
    });

    // Presentation order: newest follow-up first
    followUps.reverse();

    // Sort reminders by reminder_at ascending
    const sortedReminders = [...rawRems].sort((a, b) => {
      const timeA = a.reminder_at ? new Date(a.reminder_at).getTime() : 0;
      const timeB = b.reminder_at ? new Date(b.reminder_at).getTime() : 0;
      return timeA - timeB;
    });

    // Format reminders with dynamic Overdue detection
    const now = Date.now();
    const formattedReminders: LeadReminderItem[] = sortedReminders.map((rem) => {
      const remTime = rem.reminder_at ? new Date(rem.reminder_at).getTime() : 0;
      const isCompleted =
        rem.is_completed ||
        rem.status === "completed" ||
        rem.status === "done" ||
        rem.status === "cancelled" ||
        rem.status === "dismissed";
      const isOverdue = !isCompleted && remTime > 0 && remTime < now;
      const status = isOverdue ? "overdue" : rem.status || "pending";
      const statusLabel = isOverdue
        ? "Overdue"
        : rem.status_label || translateActivityValue(rem.status);

      return {
        ...rem,
        status,
        status_label: statusLabel,
        is_completed: isCompleted,
        is_overdue: isOverdue,
      };
    });

    // Derive lead display name
    const rawName =
      info.lead_name ||
      rawActs.find((a) => a.lead_name)?.lead_name ||
      null;
    const leadName = sanitizeLeadName(rawName);

    const rawPhone = info.phone_number || null;
    const phoneNumber = sanitizePhoneNumber(rawPhone);

    // Latest activity date
    let latestActivityDate = info.latest_activity_date || null;
    if (!latestActivityDate && followUps.length > 0) {
      latestActivityDate = followUps[0].created_at;
    } else if (!latestActivityDate && info.lead_created_at) {
      latestActivityDate = info.lead_created_at;
    }

    const latestActivityDateIst = latestActivityDate
      ? formatISTDateTime(latestActivityDate)
      : "—";

    // Derive call done date and response from latest follow-up if not on lead directly
    const callDoneDate = info.call_done_date || followUps.find((f) => f.call_done_date)?.call_done_date || null;
    const callDoneDateFormatted =
      info.call_done_date_formatted ||
      (callDoneDate ? formatReadableCallDate(callDoneDate) : null);

    const latestResponse =
      info.latest_response || followUps.find((f) => f.response)?.response || null;
    const latestResponseLabel =
      info.latest_response_label || (latestResponse ? translateActivityValue(latestResponse) : null);

    const workflowStatus =
      info.workflow_status || followUps.find((f) => f.workflow_status)?.workflow_status || null;
    const workflowStatusLabel =
      info.workflow_status_label || (workflowStatus ? translateActivityValue(workflowStatus) : null);

    groups.push({
      lead_id: leadId,
      lead_name: leadName,
      phone_number: phoneNumber,
      campaign_id: info.campaign_id || null,
      lead_created_at: info.lead_created_at || null,
      lead_created_at_formatted:
        info.lead_created_at_formatted ||
        (info.lead_created_at ? formatReadableCallDate(info.lead_created_at.slice(0, 10)) : null),
      call_done_date: callDoneDate,
      call_done_date_formatted: callDoneDateFormatted,
      workflow_status: workflowStatus,
      workflow_status_label: workflowStatusLabel,
      latest_response: latestResponse,
      latest_response_label: latestResponseLabel,
      follow_up_count: followUps.length,
      latest_activity_date: latestActivityDate,
      latest_activity_date_ist: latestActivityDateIst,
      activities: followUps,
      reminders: formattedReminders,
      has_reminders: formattedReminders.length > 0,
      pending_reminders_count: formattedReminders.filter((r) => !r.is_completed).length,
    });
  }

  // Sort groups by latest activity date descending
  groups.sort((a, b) => {
    const timeA = a.latest_activity_date ? new Date(a.latest_activity_date).getTime() : 0;
    const timeB = b.latest_activity_date ? new Date(b.latest_activity_date).getTime() : 0;
    return timeB - timeA;
  });

  return groups;
}

export interface LeadActivityFilterOptions {
  searchQuery?: string;
  workflowStatus?: string; // "all" | "pending" | "followed_up" | "completed"
  activityType?: string; // "all" | "call_logged" | "call_follow_up" | "status_change" | "client_update"
  reminderStatus?: string; // "all" | "has_reminders" | "pending_reminders" | "completed_reminders" | "no_reminders"
  sortBy?: "newest" | "oldest" | "name_asc" | "followups_desc";
}

/**
 * Filters and sorts lead activity groups dynamically without corrupting lead-level integrity.
 */
export function filterAndSortLeadGroups(
  groups: LeadActivityGroup[],
  options: LeadActivityFilterOptions
): LeadActivityGroup[] {
  const {
    searchQuery = "",
    workflowStatus = "all",
    activityType = "all",
    reminderStatus = "all",
    sortBy = "newest",
  } = options;

  const q = searchQuery.trim().toLowerCase();

  const filtered = groups.filter((group) => {
    // 1. Search filter by lead name or phone number
    if (q) {
      const nameMatch = group.lead_name.toLowerCase().includes(q);
      const phoneMatch = group.phone_number ? group.phone_number.toLowerCase().includes(q) : false;
      if (!nameMatch && !phoneMatch) {
        return false;
      }
    }

    // 2. Workflow status filter
    if (workflowStatus !== "all") {
      const currentStat = (group.workflow_status || "").toLowerCase();
      if (currentStat !== workflowStatus.toLowerCase()) {
        return false;
      }
    }

    // 3. Activity type filter
    if (activityType !== "all") {
      const hasMatchingActivity = group.activities.some(
        (a) => a.activity_type.toLowerCase() === activityType.toLowerCase()
      );
      if (!hasMatchingActivity) {
        return false;
      }
    }

    // 4. Reminder status filter
    if (reminderStatus !== "all") {
      if (reminderStatus === "has_reminders" && !group.has_reminders) {
        return false;
      }
      if (reminderStatus === "pending_reminders" && group.pending_reminders_count === 0) {
        return false;
      }
      if (reminderStatus === "completed_reminders") {
        const hasCompleted = group.reminders.some((r) => r.is_completed || r.status === "completed");
        if (!hasCompleted) return false;
      }
      if (reminderStatus === "no_reminders" && group.has_reminders) {
        return false;
      }
    }

    return true;
  });

  // Sort
  filtered.sort((a, b) => {
    if (sortBy === "name_asc") {
      return a.lead_name.localeCompare(b.lead_name);
    }
    if (sortBy === "followups_desc") {
      return b.follow_up_count - a.follow_up_count;
    }
    if (sortBy === "oldest") {
      const timeA = a.latest_activity_date ? new Date(a.latest_activity_date).getTime() : 0;
      const timeB = b.latest_activity_date ? new Date(b.latest_activity_date).getTime() : 0;
      return timeA - timeB;
    }
    // Default: "newest"
    const timeA = a.latest_activity_date ? new Date(a.latest_activity_date).getTime() : 0;
    const timeB = b.latest_activity_date ? new Date(b.latest_activity_date).getTime() : 0;
    return timeB - timeA;
  });

  return filtered;
}

