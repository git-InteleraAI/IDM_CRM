import test from "node:test";
import assert from "node:assert/strict";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../../../lib/supabase.ts";
import {
  formatISODate,
  getMonthDays,
  formatTimeRange,
  getEventTypeBadge,
} from "../utils/calendar.utils.ts";
import { calendarService } from "../services/calendar.service.ts";

// ============================================================================
// 1. CALENDAR UTILITIES TESTS
// ============================================================================

test("UNIT: getMonthDays generates correct grid length, days and Sunday tags", () => {
  // November 2026 (starts on Sunday Nov 1, 30 days)
  const days = getMonthDays(2026, 10);
  assert.strictEqual(days.length % 7, 0); // Must be a multiple of 7
  assert.ok(days.length >= 35);

  const currentMonthDays = days.filter((d) => d.isCurrentMonth);
  assert.strictEqual(currentMonthDays.length, 30);

  // Check Sunday highlighting
  const sundays = days.filter((d) => d.isSunday);
  for (const s of sundays) {
    assert.strictEqual(s.date.getDay(), 0);
  }
});

test("UNIT: formatTimeRange formats 12-hour AM/PM ranges and single times", () => {
  assert.strictEqual(
    formatTimeRange("10:00:00", "13:30:00"),
    "10:00 AM – 1:30 PM"
  );
  assert.strictEqual(
    formatTimeRange("09:15", "17:00"),
    "9:15 AM – 5:00 PM"
  );
  assert.strictEqual(formatTimeRange("14:00", null), "Starts at 2:00 PM");
  assert.strictEqual(formatTimeRange(null, "18:00"), "Ends at 6:00 PM");
  assert.strictEqual(formatTimeRange(null, null), null);
});

test("UNIT: getEventTypeBadge resolves known and fallback types", () => {
  assert.strictEqual(getEventTypeBadge("shoot").label, "Shoot");
  assert.strictEqual(getEventTypeBadge("editing").label, "Editing");
  assert.strictEqual(getEventTypeBadge("video_uploaded").label, "Uploaded");
  assert.strictEqual(getEventTypeBadge("campaign_launch").label, "Campaign Launch");
  assert.strictEqual(getEventTypeBadge("holiday").label, "Holiday");
  assert.strictEqual(getEventTypeBadge("unknown_type").label, "Event");
});

test("UNIT: formatISODate formats dates to YYYY-MM-DD", () => {
  const d = new Date(2026, 10, 25);
  assert.strictEqual(formatISODate(d), "2026-11-25");
});

// ============================================================================
// 2. ADMIN CALENDAR SERVICE INTEGRATION TESTS
// ============================================================================

test("INTEGRATION: calendarService.getAdminCalendarEvents sends auth header and query params", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-admin-token-cal",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedUrl = "";
  let capturedHeaders: Record<string, string> = {};

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedHeaders = (init?.headers as Record<string, string>) || {};

    return {
      ok: true,
      status: 200,
      json: async () => ({
        events: [
          {
            id: "evt-1",
            client_id: "c-1",
            event_date: "2026-11-20",
            title: "Commercial Shoot",
            event_type: "shoot",
          },
        ],
      }),
    } as Response;
  }) as typeof fetch;

  try {
    const events = await calendarService.getAdminCalendarEvents("c-1", 11, 2026);
    assert.strictEqual(events.length, 1);
    assert.strictEqual(events[0].title, "Commercial Shoot");
    assert.match(capturedUrl, /\/api\/admin\/clients\/c-1\/calendar-events\?month=11&year=2026/);
    assert.strictEqual(capturedHeaders.Authorization, "Bearer mock-admin-token-cal");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: calendarService.createCalendarEvent sends POST request", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-admin-token-create",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedMethod = "";
  let capturedBody = "";

  globalThis.fetch = (async (_url: string | URL | Request, init?: RequestInit) => {
    capturedMethod = init?.method || "GET";
    capturedBody = String(init?.body || "");

    return {
      ok: true,
      status: 201,
      json: async () => ({
        id: "new-evt-123",
        client_id: "c-1",
        event_date: "2026-11-28",
        title: "Product Shoot",
      }),
    } as Response;
  }) as typeof fetch;

  try {
    const created = await calendarService.createCalendarEvent("c-1", {
      event_date: "2026-11-28",
      title: "Product Shoot",
      event_type: "shoot",
    });

    assert.strictEqual(created.id, "new-evt-123");
    assert.strictEqual(capturedMethod, "POST");
    assert.match(capturedBody, /Product Shoot/);
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: calendarService.deleteCalendarEvent sends DELETE request", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-admin-token-del",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedMethod = "";
  let capturedUrl = "";

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedMethod = init?.method || "GET";

    return {
      ok: true,
      status: 200,
      json: async () => ({ message: "Deleted" }),
    } as Response;
  }) as typeof fetch;

  try {
    await calendarService.deleteCalendarEvent("c-1", "evt-delete-123");
    assert.strictEqual(capturedMethod, "DELETE");
    assert.match(capturedUrl, /\/api\/admin\/clients\/c-1\/calendar-events\/evt-delete-123$/);
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: calendarService.previewCalendarImport sends multipart request and returns layout analysis", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-admin-token-preview",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedUrl = "";
  let capturedMethod = "";

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedMethod = init?.method || "GET";

    return {
      ok: true,
      status: 200,
      json: async () => ({
        workbook_name: "ClientSchedule.xlsx",
        sheets_detected: ["November 2026", "Campaign Plan"],
        layouts_detected: {
          "November 2026": "Monthly Calendar Grid",
          "Campaign Plan": "Tabular Flat Table",
        },
        total_dates_detected: 5,
        total_activities_detected: 8,
        to_insert_count: 5,
        to_update_count: 2,
        to_skip_count: 1,
        ambiguous_count: 1,
        invalid_count: 0,
        items: [
          {
            id: "prev_0",
            event_date: "2026-11-20",
            title: "Reel Shoot Day 1",
            event_type: "shoot",
            action: "insert",
            reason: "New event",
            included: true,
            is_ambiguous: false,
          },
          {
            id: "prev_1",
            event_date: "2026-11-21",
            title: "Ambiguous Post",
            event_type: "video_uploaded",
            action: "insert",
            reason: "New event",
            included: true,
            is_ambiguous: true,
            ambiguity_options: ["2026-11-21", "2026-12-21"],
          },
        ],
        to_insert: [],
        to_update: [],
        to_skip: [],
        errors: [],
      }),
    } as Response;
  }) as typeof fetch;

  try {
    const mockFile = new File(["dummy"], "ClientSchedule.xlsx", {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });

    const preview = await calendarService.previewCalendarImport("c-1", mockFile);
    assert.strictEqual(capturedMethod, "POST");
    assert.match(capturedUrl, /\/api\/admin\/clients\/c-1\/calendar-events\/preview-import$/);
    assert.strictEqual(preview.workbook_name, "ClientSchedule.xlsx");
    assert.strictEqual(preview.sheets_detected.length, 2);
    assert.strictEqual(preview.layouts_detected["November 2026"], "Monthly Calendar Grid");
    assert.strictEqual(preview.items.length, 2);
    assert.strictEqual(preview.items[1].is_ambiguous, true);
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: calendarService.executeConfirmedCalendarImport sends reviewed items payload", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-admin-token-confirm",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedUrl = "";
  let capturedMethod = "";
  let capturedBody = "";

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedMethod = init?.method || "GET";
    capturedBody = String(init?.body || "");

    return {
      ok: true,
      status: 200,
      json: async () => ({
        message: "Calendar events merged successfully.",
        inserted: 2,
        updated: 1,
        skipped: 1,
        invalid: 0,
        errors: [],
      }),
    } as Response;
  }) as typeof fetch;

  try {
    const items = [
      {
        event_date: "2026-11-20",
        title: "Confirmed Shoot",
        event_type: "shoot",
        action: "insert" as const,
        included: true,
      },
      {
        event_date: "2026-11-21",
        title: "Excluded Draft",
        event_type: "other",
        action: "insert" as const,
        included: false,
      },
    ];

    const result = await calendarService.executeConfirmedCalendarImport("c-1", items);
    assert.strictEqual(capturedMethod, "POST");
    assert.match(capturedUrl, /\/api\/admin\/clients\/c-1\/calendar-events\/import-confirmed$/);
    assert.match(capturedBody, /Confirmed Shoot/);
    assert.strictEqual(result.inserted, 2);
    assert.strictEqual(result.updated, 1);
    assert.strictEqual(result.skipped, 1);
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

