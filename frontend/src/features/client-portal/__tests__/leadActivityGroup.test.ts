import test from "node:test";
import assert from "node:assert/strict";
import type {
  ClientActivityItem,
  LeadActivityGroup,
  LeadReminderItem,
} from "../types/clientPortal.types.ts";
import {
  filterAndSortLeadGroups,
  groupActivitiesByLead,
  isRedundantFollowUpSummary,
  sanitizeLeadName,
  sanitizePhoneNumber,
} from "../utils/activityFormatter.ts";

test("UNIT: groupActivitiesByLead groups multiple follow-ups under ONE lead with sequence numbers", () => {
  const activities: ClientActivityItem[] = [
    {
      id: "act-1",
      lead_id: "lead-101",
      lead_name: "Aarav Sharma",
      activity_type: "call_logged",
      description: "call_done_date: 2026-11-20",
      created_by: null,
      created_at: "2026-11-20T10:00:00Z",
    },
    {
      id: "act-2",
      lead_id: "lead-101",
      lead_name: "Aarav Sharma",
      activity_type: "call_follow_up",
      description: "call_done_date: 2026-11-25; response: interested; workflow_status: followed_up; comments: Demo scheduled",
      created_by: null,
      created_at: "2026-11-25T11:30:00Z",
    },
    {
      id: "act-3",
      lead_id: "lead-101",
      lead_name: "Aarav Sharma",
      activity_type: "call_follow_up",
      description: "call_done_date: 2026-11-30; response: converted; workflow_status: completed; comments: Onboarded successfully",
      created_by: null,
      created_at: "2026-11-30T14:15:00Z",
    },
  ];

  const groups = groupActivitiesByLead(activities);

  // Requirement: Every lead must appear only ONCE in the main Activity History
  assert.strictEqual(groups.length, 1);
  const group = groups[0];
  assert.strictEqual(group.lead_id, "lead-101");
  assert.strictEqual(group.lead_name, "Aarav Sharma");
  assert.strictEqual(group.follow_up_count, 3);

  // Follow-ups are presented newest first, but carry chronological sequence numbers
  assert.strictEqual(group.activities.length, 3);
  assert.strictEqual(group.activities[0].id, "act-3");
  assert.strictEqual(group.activities[0].sequence_number, 3);
  assert.strictEqual(group.activities[1].id, "act-2");
  assert.strictEqual(group.activities[1].sequence_number, 2);
  assert.strictEqual(group.activities[2].id, "act-1");
  assert.strictEqual(group.activities[2].sequence_number, 1);
});

test("UNIT: groupActivitiesByLead attaches multiple reminders to the corresponding lead", () => {
  const activities: ClientActivityItem[] = [
    {
      id: "act-1",
      lead_id: "lead-202",
      lead_name: "Priya Patel",
      activity_type: "call_logged",
      description: "call_done_date: 2026-11-28",
      created_by: null,
      created_at: "2026-11-28T09:00:00Z",
    },
  ];

  const reminders: LeadReminderItem[] = [
    {
      id: "rem-1",
      lead_id: "lead-202",
      reminder_at: "2026-11-29T10:00:00Z",
      reminder_at_ist: "29 November 2026, 3:30 PM",
      note: "Send proposal deck",
      status: "completed",
      status_label: "Completed",
      created_at: "2026-11-28T09:05:00Z",
      updated_at: "2026-11-29T10:30:00Z",
      is_completed: true,
    },
    {
      id: "rem-2",
      lead_id: "lead-202",
      reminder_at: "2026-12-02T11:00:00Z",
      reminder_at_ist: "2 December 2026, 4:30 PM",
      note: "Follow up on contract signature",
      status: "pending",
      status_label: "Pending",
      created_at: "2026-11-28T09:05:00Z",
      updated_at: "2026-11-28T09:05:00Z",
      is_completed: false,
    },
  ];

  const groups = groupActivitiesByLead(activities, undefined, reminders);

  assert.strictEqual(groups.length, 1);
  const group = groups[0];
  assert.strictEqual(group.lead_id, "lead-202");
  assert.strictEqual(group.has_reminders, true);
  assert.strictEqual(group.reminders.length, 2);
  assert.strictEqual(group.pending_reminders_count, 1);

  // Check reminders are attached directly under their parent lead
  assert.strictEqual(group.reminders[0].id, "rem-1");
  assert.strictEqual(group.reminders[1].id, "rem-2");
});

test("UNIT: groupActivitiesByLead differentiates multiple leads with IDENTICAL names by lead_id", () => {
  // Two distinct leads who happen to share the exact same name
  const activities: ClientActivityItem[] = [
    {
      id: "act-1",
      lead_id: "lead-alpha-999",
      lead_name: "Rahul Verma",
      activity_type: "call_logged",
      description: "call_done_date: 2026-11-29",
      created_by: null,
      created_at: "2026-11-29T10:00:00Z",
    },
    {
      id: "act-2",
      lead_id: "lead-beta-888",
      lead_name: "Rahul Verma",
      activity_type: "call_logged",
      description: "call_done_date: 2026-11-30",
      created_by: null,
      created_at: "2026-11-30T10:00:00Z",
    },
  ];

  const groups = groupActivitiesByLead(activities);

  // Must group by lead_id, NOT by lead_name. Therefore must be 2 distinct groups.
  assert.strictEqual(groups.length, 2);
  const ids = groups.map((g) => g.lead_id);
  assert.ok(ids.includes("lead-alpha-999"));
  assert.ok(ids.includes("lead-beta-888"));
  assert.strictEqual(groups[0].lead_name, "Rahul Verma");
  assert.strictEqual(groups[1].lead_name, "Rahul Verma");
});

test("UNIT: groupActivitiesByLead supports leads without activities or without reminders", () => {
  const leadsInfo: Record<string, Partial<LeadActivityGroup>> = {
    "lead-empty-1": {
      lead_name: "New Lead Without Activities",
      lead_created_at: "2026-11-30T10:00:00Z",
      workflow_status: "pending",
    },
  };

  const groups = groupActivitiesByLead([], leadsInfo, []);

  assert.strictEqual(groups.length, 1);
  assert.strictEqual(groups[0].lead_id, "lead-empty-1");
  assert.strictEqual(groups[0].activities.length, 0);
  assert.strictEqual(groups[0].reminders.length, 0);
  assert.strictEqual(groups[0].has_reminders, false);
  assert.strictEqual(groups[0].follow_up_count, 0);
});

test("UNIT: filterAndSortLeadGroups filters by search query on name and phone", () => {
  const groups: LeadActivityGroup[] = [
    {
      lead_id: "lead-1",
      lead_name: "Vikram Malhotra",
      phone_number: "+91 98765 43210",
      follow_up_count: 2,
      latest_activity_date: "2026-11-30T12:00:00Z",
      latest_activity_date_ist: "30 November 2026, 5:30 PM",
      activities: [],
      reminders: [],
      has_reminders: false,
      pending_reminders_count: 0,
      workflow_status: "pending",
    },
    {
      lead_id: "lead-2",
      lead_name: "Ananya Iyer",
      phone_number: "+91 91234 56789",
      follow_up_count: 1,
      latest_activity_date: "2026-11-28T12:00:00Z",
      latest_activity_date_ist: "28 November 2026, 5:30 PM",
      activities: [],
      reminders: [],
      has_reminders: false,
      pending_reminders_count: 0,
      workflow_status: "completed",
    },
  ];

  // Search by name
  const nameResults = filterAndSortLeadGroups(groups, { searchQuery: "Vikram" });
  assert.strictEqual(nameResults.length, 1);
  assert.strictEqual(nameResults[0].lead_id, "lead-1");

  // Search by phone number
  const phoneResults = filterAndSortLeadGroups(groups, { searchQuery: "91234" });
  assert.strictEqual(phoneResults.length, 1);
  assert.strictEqual(phoneResults[0].lead_id, "lead-2");

  // Unmatched search
  const noMatch = filterAndSortLeadGroups(groups, { searchQuery: "NonExistent" });
  assert.strictEqual(noMatch.length, 0);
});

test("UNIT: filterAndSortLeadGroups filters by workflow status, activity type, and reminder status", () => {
  const groups: LeadActivityGroup[] = [
    {
      lead_id: "lead-1",
      lead_name: "Lead Alpha",
      workflow_status: "pending",
      follow_up_count: 1,
      latest_activity_date: "2026-11-30T12:00:00Z",
      latest_activity_date_ist: "30 November 2026, 5:30 PM",
      activities: [
        {
          id: "act-1",
          sequence_number: 1,
          activity_type: "call_follow_up",
          activity_title: "Call follow-up recorded",
          created_at: "2026-11-30T12:00:00Z",
          created_at_ist: "30 November 2026, 5:30 PM",
          summary: "Follow-up recorded",
          description: "call_done_date: 2026-11-30",
        },
      ],
      reminders: [
        {
          id: "rem-1",
          lead_id: "lead-1",
          reminder_at: "2026-12-01T10:00:00Z",
          reminder_at_ist: "1 December 2026, 3:30 PM",
          note: "Demo",
          status: "pending",
          status_label: "Pending",
          created_at: "2026-11-30T12:00:00Z",
          updated_at: "2026-11-30T12:00:00Z",
          is_completed: false,
        },
      ],
      has_reminders: true,
      pending_reminders_count: 1,
    },
    {
      lead_id: "lead-2",
      lead_name: "Lead Beta",
      workflow_status: "completed",
      follow_up_count: 1,
      latest_activity_date: "2026-11-25T12:00:00Z",
      latest_activity_date_ist: "25 November 2026, 5:30 PM",
      activities: [
        {
          id: "act-2",
          sequence_number: 1,
          activity_type: "status_change",
          activity_title: "Lead status updated",
          created_at: "2026-11-25T12:00:00Z",
          created_at_ist: "25 November 2026, 5:30 PM",
          summary: "Lead status updated to Completed",
          description: "workflow_status: completed",
        },
      ],
      reminders: [],
      has_reminders: false,
      pending_reminders_count: 0,
    },
  ];

  // Filter by workflow status
  const pendingOnly = filterAndSortLeadGroups(groups, { workflowStatus: "pending" });
  assert.strictEqual(pendingOnly.length, 1);
  assert.strictEqual(pendingOnly[0].lead_id, "lead-1");

  // Filter by activity type
  const followUpOnly = filterAndSortLeadGroups(groups, { activityType: "call_follow_up" });
  assert.strictEqual(followUpOnly.length, 1);
  assert.strictEqual(followUpOnly[0].lead_id, "lead-1");

  // Filter by reminder status
  const withReminders = filterAndSortLeadGroups(groups, { reminderStatus: "has_reminders" });
  assert.strictEqual(withReminders.length, 1);
  assert.strictEqual(withReminders[0].lead_id, "lead-1");

  const noReminders = filterAndSortLeadGroups(groups, { reminderStatus: "no_reminders" });
  assert.strictEqual(noReminders.length, 1);
  assert.strictEqual(noReminders[0].lead_id, "lead-2");
});

test("UNIT: filterAndSortLeadGroups supports multiple sort orders", () => {
  const groups: LeadActivityGroup[] = [
    {
      lead_id: "lead-1",
      lead_name: "Zoya Khan",
      follow_up_count: 1,
      latest_activity_date: "2026-11-20T10:00:00Z",
      latest_activity_date_ist: "20 November 2026",
      activities: [],
      reminders: [],
      has_reminders: false,
      pending_reminders_count: 0,
    },
    {
      lead_id: "lead-2",
      lead_name: "Amit Sen",
      follow_up_count: 5,
      latest_activity_date: "2026-11-30T10:00:00Z",
      latest_activity_date_ist: "30 November 2026",
      activities: [],
      reminders: [],
      has_reminders: false,
      pending_reminders_count: 0,
    },
  ];

  // Sort by newest
  const newest = filterAndSortLeadGroups(groups, { sortBy: "newest" });
  assert.strictEqual(newest[0].lead_id, "lead-2");

  // Sort by oldest
  const oldest = filterAndSortLeadGroups(groups, { sortBy: "oldest" });
  assert.strictEqual(oldest[0].lead_id, "lead-1");

  // Sort by name A-Z
  const nameAsc = filterAndSortLeadGroups(groups, { sortBy: "name_asc" });
  assert.strictEqual(nameAsc[0].lead_id, "lead-2"); // "Amit Sen" before "Zoya Khan"

  // Sort by most follow-ups
  const mostFollowups = filterAndSortLeadGroups(groups, { sortBy: "followups_desc" });
  assert.strictEqual(mostFollowups[0].lead_id, "lead-2"); // 5 follow-ups before 1
});

test("UNIT: Large dataset grouping stress check performs without degradation", () => {
  const activities: ClientActivityItem[] = [];
  const totalLeads = 100;
  const actsPerLead = 5;

  for (let i = 0; i < totalLeads; i++) {
    for (let j = 0; j < actsPerLead; j++) {
      activities.push({
        id: `act-${i}-${j}`,
        lead_id: `lead-stress-${i}`,
        lead_name: `Stress Lead ${i}`,
        activity_type: "call_follow_up",
        description: `call_done_date: 2026-11-${10 + j}; response: interested`,
        created_by: null,
        created_at: `2026-11-${10 + j}T12:00:00Z`,
      });
    }
  }

  const start = Date.now();
  const groups = groupActivitiesByLead(activities);
  const elapsed = Date.now() - start;

  assert.strictEqual(groups.length, totalLeads);
  assert.strictEqual(groups[0].activities.length, actsPerLead);
  assert.ok(elapsed < 200, `Expected grouping under 200ms, took ${elapsed}ms`);
});

test("UNIT: sanitizeLeadName rejects database column names and defaults safely", () => {
  assert.strictEqual(sanitizeLeadName("Arjun Mehta"), "Arjun Mehta");
  assert.strictEqual(sanitizeLeadName("full_name"), "Name unavailable");
  assert.strictEqual(sanitizeLeadName("FULL_NAME"), "Name unavailable");
  assert.strictEqual(sanitizeLeadName("lead_name"), "Name unavailable");
  assert.strictEqual(sanitizeLeadName("name"), "Name unavailable");
  assert.strictEqual(sanitizeLeadName("unnamed lead"), "Name unavailable");
  assert.strictEqual(sanitizeLeadName("null"), "Name unavailable");
  assert.strictEqual(sanitizeLeadName("undefined"), "Name unavailable");
  assert.strictEqual(sanitizeLeadName("none"), "Name unavailable");
  assert.strictEqual(sanitizeLeadName(""), "Name unavailable");
  assert.strictEqual(sanitizeLeadName("   "), "Name unavailable");
  assert.strictEqual(sanitizeLeadName(null), "Name unavailable");
  assert.strictEqual(sanitizeLeadName(undefined), "Name unavailable");
});

test("UNIT: sanitizePhoneNumber rejects database column names and returns null", () => {
  assert.strictEqual(sanitizePhoneNumber("+91 9123456789"), "+91 9123456789");
  assert.strictEqual(sanitizePhoneNumber("phone_number"), null);
  assert.strictEqual(sanitizePhoneNumber("PHONE_NUMBER"), null);
  assert.strictEqual(sanitizePhoneNumber("phone"), null);
  assert.strictEqual(sanitizePhoneNumber("mobile"), null);
  assert.strictEqual(sanitizePhoneNumber("contact"), null);
  assert.strictEqual(sanitizePhoneNumber("null"), null);
  assert.strictEqual(sanitizePhoneNumber("undefined"), null);
  assert.strictEqual(sanitizePhoneNumber("none"), null);
  assert.strictEqual(sanitizePhoneNumber(""), null);
  assert.strictEqual(sanitizePhoneNumber("   "), null);
  assert.strictEqual(sanitizePhoneNumber(null), null);
  assert.strictEqual(sanitizePhoneNumber(undefined), null);
});

test("UNIT: isRedundantFollowUpSummary detects redundant parrot summaries", () => {
  const redundant1 = {
    id: "f-1",
    sequence_number: 1,
    activity_type: "call_follow_up",
    activity_title: "Call follow-up recorded",
    created_at: "2026-11-30T10:00:00Z",
    created_at_ist: "30 November 2026",
    summary: "Response: No response. Status: Pending. Call date: 30 November 2026. Notes recorded.",
    description: "",
  };
  assert.strictEqual(isRedundantFollowUpSummary(redundant1), true);

  const customNarrative = {
    id: "f-2",
    sequence_number: 2,
    activity_type: "call_follow_up",
    activity_title: "Call follow-up recorded",
    created_at: "2026-11-30T10:00:00Z",
    created_at_ist: "30 November 2026",
    summary: "Spoke with client regarding quarterly ROI and agreed to sign agreement tomorrow.",
    description: "",
  };
  assert.strictEqual(isRedundantFollowUpSummary(customNarrative), false);

  const nonFollowUp = {
    id: "f-3",
    sequence_number: 3,
    activity_type: "status_change",
    activity_title: "Lead status updated",
    created_at: "2026-11-30T10:00:00Z",
    created_at_ist: "30 November 2026",
    summary: "Lead status updated to Completed",
    description: "",
  };
  assert.strictEqual(isRedundantFollowUpSummary(nonFollowUp), false);
});

test("UNIT: groupActivitiesByLead sanitizes literal names and flags overdue reminders", () => {
  const activities: ClientActivityItem[] = [
    {
      id: "act-1",
      lead_id: "lead-lit-1",
      lead_name: "full_name",
      activity_type: "call_logged",
      description: "call_done_date: 2026-11-30",
      created_by: null,
      created_at: "2026-11-30T10:00:00Z",
    },
  ];

  const reminders: LeadReminderItem[] = [
    {
      id: "rem-past",
      lead_id: "lead-lit-1",
      reminder_at: "2020-01-01T10:00:00Z", // Past date
      reminder_at_ist: "1 January 2020",
      status: "pending",
      status_label: "Pending",
      created_at: "2020-01-01T09:00:00Z",
      updated_at: "2020-01-01T09:00:00Z",
      is_completed: false,
    },
    {
      id: "rem-future",
      lead_id: "lead-lit-1",
      reminder_at: "2099-01-01T10:00:00Z", // Future date
      reminder_at_ist: "1 January 2099",
      status: "pending",
      status_label: "Pending",
      created_at: "2026-11-30T09:00:00Z",
      updated_at: "2026-11-30T09:00:00Z",
      is_completed: false,
    },
  ];

  const leadsInfo: Record<string, Partial<LeadActivityGroup>> = {
    "lead-lit-1": {
      lead_name: "full_name",
      phone_number: "phone_number",
    },
  };

  const groups = groupActivitiesByLead(activities, leadsInfo, reminders);
  assert.strictEqual(groups.length, 1);
  const g = groups[0];

  // Literal database names must never be rendered as values
  assert.strictEqual(g.lead_name, "Name unavailable");
  assert.strictEqual(g.phone_number, null);

  // Overdue status check
  const pastRem = g.reminders.find((r) => r.id === "rem-past");
  assert.strictEqual(pastRem?.is_overdue, true);
  assert.strictEqual(pastRem?.status, "overdue");
  assert.strictEqual(pastRem?.status_label, "Overdue");

  const futureRem = g.reminders.find((r) => r.id === "rem-future");
  assert.strictEqual(futureRem?.is_overdue, false);
  assert.strictEqual(futureRem?.status, "pending");
  assert.strictEqual(futureRem?.status_label, "Pending");
});

