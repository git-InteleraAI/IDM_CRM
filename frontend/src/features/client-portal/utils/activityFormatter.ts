/**
 * Formats raw system and database activity strings into clean, human-readable SaaS descriptions.
 * Prevents technical database field names (e.g., "workflow_status: completed") from being exposed to clients.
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
