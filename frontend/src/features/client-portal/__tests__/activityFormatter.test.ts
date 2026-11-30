import test from "node:test";
import assert from "node:assert/strict";
import {
  formatActivityDescription,
  formatActivityItem,
  formatISTDateTime,
  formatReadableCallDate,
  parseActivityDescription,
  resolveActivityTitle,
  translateActivityValue,
} from "../utils/activityFormatter.ts";

test("UNIT: formatActivityDescription translates technical workflow status into human-readable text", () => {
  assert.strictEqual(
    formatActivityDescription("Updated lead workflow_status: completed"),
    "Lead marked as Completed"
  );
  assert.strictEqual(
    formatActivityDescription("workflow_status: followed_up"),
    "Lead status changed to Followed Up"
  );
  assert.strictEqual(
    formatActivityDescription("workflow_status: pending"),
    "Lead status set to Pending"
  );
});

test("UNIT: formatActivityDescription translates lead responses and call dates", () => {
  assert.strictEqual(
    formatActivityDescription("response: converted"),
    "Lead successfully Converted"
  );
  assert.strictEqual(
    formatActivityDescription("response: interested"),
    "Lead marked as Interested"
  );
  assert.strictEqual(
    formatActivityDescription("Updated call_done_date to 2026-11-20"),
    "Call date recorded"
  );
  assert.strictEqual(
    formatActivityDescription("Added reminder for next week"),
    "Follow-up scheduled"
  );
});

test("UNIT: formatActivityDescription safely sanitizes unknown technical strings", () => {
  assert.strictEqual(formatActivityDescription(""), "Activity recorded");
  assert.strictEqual(formatActivityDescription(null), "Activity recorded");
  assert.strictEqual(
    formatActivityDescription('{"status": "lead_imported"}'),
    "status : lead imported"
  );
});

test("UNIT: resolveActivityTitle returns client-friendly titles and handles unknown types", () => {
  assert.strictEqual(resolveActivityTitle("call_logged"), "Call date updated");
  assert.strictEqual(resolveActivityTitle("call_follow_up"), "Call follow-up recorded");
  assert.strictEqual(resolveActivityTitle("status_change"), "Lead status updated");
  assert.strictEqual(resolveActivityTitle("client_update"), "Lead information updated");

  // Unknown activity types
  assert.strictEqual(resolveActivityTitle("external_sync_hook"), "External Sync Hook");
  assert.strictEqual(resolveActivityTitle("custom-status"), "Custom Status");

  // Missing values
  assert.strictEqual(resolveActivityTitle(null), "Activity recorded");
  assert.strictEqual(resolveActivityTitle(""), "Activity recorded");
});

test("UNIT: translateActivityValue translates technical status and response values", () => {
  assert.strictEqual(translateActivityValue("no_response"), "No response");
  assert.strictEqual(translateActivityValue("not_contacted"), "Not contacted");
  assert.strictEqual(translateActivityValue("pending"), "Pending");
  assert.strictEqual(translateActivityValue("followed_up"), "Followed up");
  assert.strictEqual(translateActivityValue("converted"), "Converted");
  assert.strictEqual(translateActivityValue("completed"), "Completed");
  assert.strictEqual(translateActivityValue("interested"), "Interested");
  assert.strictEqual(translateActivityValue("call_back_required"), "Call back required");
  assert.strictEqual(translateActivityValue("not_interested"), "Not interested");
  assert.strictEqual(translateActivityValue("invalid_contact"), "Invalid contact");
  assert.strictEqual(translateActivityValue("none"), "None");
  assert.strictEqual(translateActivityValue("cleared"), "None");

  // Unknown values safely formatted
  assert.strictEqual(translateActivityValue("custom_vendor_lead"), "Custom Vendor Lead");
  assert.strictEqual(translateActivityValue(null), "None");
  assert.strictEqual(translateActivityValue(undefined), "None");
});

test("UNIT: formatISTDateTime formats timestamps into readable Asia/Kolkata timezone", () => {
  // UTC 10:55:00 is 16:25 (4:25 PM) IST
  const formatted = formatISTDateTime("2026-11-30T10:55:00Z");
  assert.strictEqual(formatted, "30 November 2026, 4:25 PM");

  // Fallbacks for missing / invalid
  assert.strictEqual(formatISTDateTime(null), "—");
  assert.strictEqual(formatISTDateTime(undefined), "—");
  assert.strictEqual(formatISTDateTime(""), "—");
});

test("UNIT: formatReadableCallDate avoids timezone shift and formats pure dates", () => {
  assert.strictEqual(formatReadableCallDate("2026-11-30"), "30 November 2026");
  assert.strictEqual(formatReadableCallDate("2026-05-04"), "4 May 2026");
  assert.strictEqual(formatReadableCallDate(null), null);
  assert.strictEqual(formatReadableCallDate("none"), null);
});

test("UNIT: parseActivityDescription parses key-value pairs and extracts structured fields", () => {
  const parsed = parseActivityDescription(
    "call_done_date: 2026-11-30; response: no_response; workflow_status: pending; comments: Need follow up"
  );
  assert.strictEqual(parsed.callDoneDate, "2026-11-30");
  assert.strictEqual(parsed.callDoneDateFormatted, "30 November 2026");
  assert.strictEqual(parsed.response, "No response");
  assert.strictEqual(parsed.workflowStatus, "Pending");
  assert.strictEqual(parsed.comments, "Need follow up");
});

test("UNIT: formatActivityItem formats call date update without raw database keys", () => {
  const item = formatActivityItem({
    id: "act-1",
    activity_type: "call_logged",
    description: "call_done_date: 2026-11-30",
    created_at: "2026-11-30T10:55:00Z",
    lead_name: "Rahul Sharma",
  });

  assert.strictEqual(item.title, "Call date updated");
  assert.strictEqual(item.leadName, "Rahul Sharma");
  assert.strictEqual(item.createdAtIst, "30 November 2026, 4:25 PM");
  assert.strictEqual(item.callDoneDateFormatted, "30 November 2026");
  assert.strictEqual(item.summary, "Call date set to 30 November 2026");

  // Critical check: no raw database keys in client-facing output
  assert.strictEqual(item.summary.includes("call_done_date:"), false);
  assert.strictEqual(item.title.includes("call_logged"), false);
});

test("UNIT: formatActivityItem formats call follow-up with no_response, status, and comments", () => {
  const item = formatActivityItem({
    id: "act-2",
    activity_type: "call_follow_up",
    description:
      "call_done_date: 2026-11-30; response: no_response; workflow_status: pending; comments: The Lead is Not Responding",
    created_at: "2026-11-30T10:55:00Z",
    lead_name: "Anita Desai",
  });

  assert.strictEqual(item.title, "Call follow-up recorded");
  assert.strictEqual(item.leadName, "Anita Desai");
  assert.strictEqual(item.response, "No response");
  assert.strictEqual(item.workflowStatus, "Pending");
  assert.strictEqual(item.callDoneDateFormatted, "30 November 2026");
  assert.strictEqual(item.comments, "The Lead is Not Responding");

  // Verify readable summary combines info cleanly
  assert.ok(item.summary.includes("Response: No response"));
  assert.ok(item.summary.includes("Status: Pending"));
  assert.ok(item.summary.includes("Notes recorded"));

  // Critical check: no raw database keys in client-facing output
  assert.strictEqual(item.summary.includes("workflow_status:"), false);
  assert.strictEqual(item.summary.includes("response:"), false);
  assert.strictEqual(item.summary.includes("no_response"), false);
});

test("UNIT: formatActivityItem formats status change", () => {
  const item = formatActivityItem({
    id: "act-3",
    activity_type: "status_change",
    description: "workflow_status: completed",
    created_at: "2026-11-30T10:55:00Z",
    lead_name: "Karan Patel",
  });

  assert.strictEqual(item.title, "Lead status updated");
  assert.strictEqual(item.workflowStatus, "Completed");
  assert.strictEqual(item.summary, "Lead status updated to Completed");
  assert.strictEqual(item.summary.includes("workflow_status:"), false);
});

test("UNIT: formatActivityItem handles existing historical records and unstructured text", () => {
  const item = formatActivityItem({
    id: "act-4",
    activity_type: "client_update",
    description: "Updated lead workflow_status: completed",
    created_at: "2026-11-30T10:55:00Z",
    lead_name: "Sneha Reddy",
  });

  assert.strictEqual(item.title, "Lead information updated");
  assert.strictEqual(item.workflowStatus, "Completed");
  assert.ok(!item.summary.includes("workflow_status:"));
});

test("UNIT: formatActivityItem handles missing values and unknown activity types safely", () => {
  const item = formatActivityItem({
    id: "act-5",
    activity_type: "custom_integration_event",
    description: "",
    created_at: "",
    lead_name: null,
  });

  assert.strictEqual(item.title, "Custom Integration Event");
  assert.strictEqual(item.leadName, "Lead");
  assert.strictEqual(item.createdAtIst, "—");
  assert.strictEqual(item.summary, "Activity recorded");
});
