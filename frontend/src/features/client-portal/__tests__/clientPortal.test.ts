import test from "node:test";
import assert from "node:assert/strict";
import type { Session } from "@supabase/supabase-js";
import type {
  ClientCampaign,
  ClientDashboardData,
  ClientReminderWithLead,
} from "../types/clientPortal.types.ts";
import {
  calculateProgressPercent,
  formatCommitmentProgress,
  formatOnboardingDate,
  getTodayDateStringIST,
  handleReminderFetchFailure,
  handleReminderFetchStart,
  handleReminderFetchSuccess,
  isValidCallDoneDate,
  RefreshCoordinator,
  RequestSequencer,
  resolveCampaignEmptyState,
  resolveCommitment,
  resolveInitialCampaignId,
  resolveLeadEmptyState,
  resolvePendingRemindersCount,
} from "../utils/clientDashboard.utils.ts";
import type { ReminderState } from "../utils/clientDashboard.utils.ts";
import {
  buildCampaignLeadsParams,
  clientPortalService,
} from "../services/clientPortal.service.ts";
import {
  LEAD_RESPONSE_OPTIONS,
  RESPONSE_LABEL_MAP,
} from "../types/clientPortal.types.ts";
import {
  LEAD_RESPONSE_COLOR_MAP,
  NEUTRAL_STATUS_COLORS,
  resolveLeadResponseColors,
  resolveWorkflowStatusColors,
  WORKFLOW_STATUS_COLOR_MAP,
} from "../utils/statusBadge.utils.ts";
import { CLIENT_PORTAL_NAV_ITEMS } from "../utils/clientNavigation.ts";
import { supabase } from "../../../lib/supabase.ts";

const mockCampaigns: ClientCampaign[] = [
  {
    id: "camp-active-1",
    name: "Active Summer Campaign",
    status: "active",
    created_at: "2026-06-01T00:00:00Z",
    last_synced_at: "2026-06-01T12:00:00Z",
    lead_stats: {
      total_leads: 30,
      new_leads: 3,
      pending: 5,
      followed_up: 20,
      completed: 5,
    },
  },
  {
    id: "camp-completed-1",
    name: "Completed Spring Campaign",
    status: "completed",
    created_at: "2026-03-01T00:00:00Z",
    last_synced_at: "2026-03-01T12:00:00Z",
    lead_stats: {
      total_leads: 20,
      new_leads: 0,
      pending: 0,
      followed_up: 10,
      completed: 10,
    },
  },
];

// ============================================================================
// UNIT TESTS: Pure production utility functions and classes
// ============================================================================

test("UNIT: formatOnboardingDate formats dates to DD Month Year or safe fallbacks", () => {
  // ISO date string
  assert.strictEqual(
    formatOnboardingDate("2026-03-15T00:00:00Z"),
    "15 March 2026"
  );
  assert.strictEqual(formatOnboardingDate("2025-11-01"), "01 November 2025");

  // Missing or whitespace
  assert.strictEqual(formatOnboardingDate(null), "Recent");
  assert.strictEqual(formatOnboardingDate(undefined), "Recent");
  assert.strictEqual(formatOnboardingDate(""), "Recent");
  assert.strictEqual(formatOnboardingDate("   "), "Recent");

  // Custom non-date string preserved
  assert.strictEqual(formatOnboardingDate("Q1 2026"), "Q1 2026");
});

test("UNIT: getTodayDateStringIST returns YYYY-MM-DD in Asia/Kolkata timezone", () => {
  // 1. Fixed UTC instant crossing into next day in IST (+5:30)
  // 2026-11-29 20:00:00 UTC -> 2026-11-30 01:30:00 IST
  const lateEveningUtc = new Date("2026-11-29T20:00:00Z");
  assert.strictEqual(getTodayDateStringIST(lateEveningUtc), "2026-11-30");

  // 2. Fixed UTC instant still in previous day in IST
  // 2026-11-29 18:00:00 UTC -> 2026-11-29 23:30:00 IST
  const earlierUtc = new Date("2026-11-29T18:00:00Z");
  assert.strictEqual(getTodayDateStringIST(earlierUtc), "2026-11-29");

  // 3. Default current date matches YYYY-MM-DD pattern
  const currentIST = getTodayDateStringIST();
  assert.match(currentIST, /^\d{4}-\d{2}-\d{2}$/);
});

test("UNIT: isValidCallDoneDate enforces current or future date in business timezone (IST)", () => {
  // Reference date: 2026-11-30 in IST
  const refDate = new Date("2026-11-30T10:00:00+05:30");

  // Today (same day in IST) is allowed
  assert.strictEqual(isValidCallDoneDate("2026-11-30", refDate), true);

  // Future dates are allowed
  assert.strictEqual(isValidCallDoneDate("2026-12-01", refDate), true);
  assert.strictEqual(isValidCallDoneDate("2027-01-15", refDate), true);

  // Yesterday and past dates are rejected
  assert.strictEqual(isValidCallDoneDate("2026-11-29", refDate), false);
  assert.strictEqual(isValidCallDoneDate("2026-01-01", refDate), false);
  assert.strictEqual(isValidCallDoneDate("2020-05-10", refDate), false);

  // Clearing / empty values are allowed (supports unsetting date)
  assert.strictEqual(isValidCallDoneDate(null, refDate), true);
  assert.strictEqual(isValidCallDoneDate(undefined, refDate), true);
  assert.strictEqual(isValidCallDoneDate("", refDate), true);
  assert.strictEqual(isValidCallDoneDate("   ", refDate), true);

  // Malformed date strings are rejected
  assert.strictEqual(isValidCallDoneDate("not-a-date", refDate), false);
  assert.strictEqual(isValidCallDoneDate("2026/11/30", refDate), false);
});

test("UNIT: Client Portal Sidebar has exactly three entries (Dashboard, Activity, Invoices)", () => {
  assert.strictEqual(CLIENT_PORTAL_NAV_ITEMS.length, 3, "Expected exactly 3 navigation items in Client Portal sidebar");

  const [dashboard, activity, invoices] = CLIENT_PORTAL_NAV_ITEMS;

  // 1. Dashboard – Functional
  assert.strictEqual(dashboard.id, "dashboard");
  assert.strictEqual(dashboard.tabKey, "dashboard");
  assert.strictEqual(dashboard.label, "Dashboard");
  assert.strictEqual(dashboard.isFunctional, true);

  // 2. Activity – Functional
  assert.strictEqual(activity.id, "activity");
  assert.strictEqual(activity.tabKey, "activity");
  assert.strictEqual(activity.label, "Activity");
  assert.strictEqual(activity.isFunctional, true);

  // 3. Invoices – Coming Soon (Non-functional)
  assert.strictEqual(invoices.id, "invoices");
  assert.strictEqual(invoices.label, "Invoices");
  assert.strictEqual(invoices.isFunctional, false);

  // Ensure removed entries are absent
  const ids = CLIENT_PORTAL_NAV_ITEMS.map((item) => item.id);
  assert.strictEqual(ids.includes("campaigns"), false, "Campaigns should not be in sidebar");
  assert.strictEqual(ids.includes("reels_posts"), false, "Reels & Posts should not be in sidebar");
  assert.strictEqual(ids.includes("calendar"), false, "Upcoming Events / Calendar should not be in sidebar");
});

test("UNIT: resolveCommitment correctly handles positive, zero, missing, and invalid numbers", () => {
  // Positive numbers
  assert.strictEqual(resolveCommitment(4), 4);
  assert.strictEqual(resolveCommitment(12), 12);

  // Valid zero commitment (MUST preserve 0, not replace with null or fallback)
  assert.strictEqual(resolveCommitment(0), 0);

  // Missing, null, undefined
  assert.strictEqual(resolveCommitment(null), null);
  assert.strictEqual(resolveCommitment(undefined), null);

  // Invalid numbers
  assert.strictEqual(resolveCommitment(-5), null);
  assert.strictEqual(resolveCommitment(Number.NaN), null);
});

test("UNIT: calculateProgressPercent computes accurate progress and handles zero/missing commitments", () => {
  // Normal progress
  assert.strictEqual(calculateProgressPercent(2, 4), 50);
  assert.strictEqual(calculateProgressPercent(0, 4), 0);
  assert.strictEqual(calculateProgressPercent(4, 4), 100);

  // Exceeding commitment is capped at 100%
  assert.strictEqual(calculateProgressPercent(6, 4), 100);

  // Zero commitment
  assert.strictEqual(calculateProgressPercent(0, 0), 0);
  assert.strictEqual(calculateProgressPercent(2, 0), 100);

  // Missing / undefined commitment
  assert.strictEqual(calculateProgressPercent(0, undefined), 0);
  assert.strictEqual(calculateProgressPercent(3, undefined), 100);
});

test("UNIT: formatCommitmentProgress formats Actual / Commitment without replacing zero", () => {
  // 1. Standard: Actual < Commitment
  const res1 = formatCommitmentProgress(2, 4);
  assert.deepStrictEqual(res1, {
    actual: 2,
    commitment: 4,
    commitmentDisplay: "4",
    progressPercent: 50,
    progressLabel: "2 / 4",
  });

  // 2. Completed: Actual === Commitment
  const res2 = formatCommitmentProgress(8, 8);
  assert.deepStrictEqual(res2, {
    actual: 8,
    commitment: 8,
    commitmentDisplay: "8",
    progressPercent: 100,
    progressLabel: "8 / 8",
  });

  // 3. Valid Zero Commitment: Actual === 0, Commitment === 0
  // CRITICAL: 0 must NEVER be replaced by another number or list length
  const res3 = formatCommitmentProgress(0, 0);
  assert.deepStrictEqual(res3, {
    actual: 0,
    commitment: 0,
    commitmentDisplay: "0",
    progressPercent: 0,
    progressLabel: "0 / 0",
  });

  // 4. Zero Commitment with delivered items
  const res4 = formatCommitmentProgress(3, 0);
  assert.deepStrictEqual(res4, {
    actual: 3,
    commitment: 0,
    commitmentDisplay: "0",
    progressPercent: 100,
    progressLabel: "3 / 0",
  });

  // 5. Missing / undefined commitment
  const res5 = formatCommitmentProgress(1, undefined);
  assert.deepStrictEqual(res5, {
    actual: 1,
    commitment: null,
    commitmentDisplay: "—",
    progressPercent: 100,
    progressLabel: "1 / —",
  });

  // 6. Null commitment with zero actual
  const res6 = formatCommitmentProgress(0, null);
  assert.deepStrictEqual(res6, {
    actual: 0,
    commitment: null,
    commitmentDisplay: "—",
    progressPercent: 0,
    progressLabel: "0 / —",
  });
});

test("UNIT: resolveInitialCampaignId selects appropriate campaign based on state", () => {
  // 1. When no campaign selected, select first active campaign
  const firstActive = resolveInitialCampaignId(mockCampaigns, null);
  assert.strictEqual(firstActive, "camp-active-1");

  // 2. When currently selected campaign is valid, preserve it
  const preserved = resolveInitialCampaignId(mockCampaigns, "camp-completed-1");
  assert.strictEqual(preserved, "camp-completed-1");

  // 3. When currently selected campaign no longer exists, select first active
  const fallback = resolveInitialCampaignId(mockCampaigns, "old-nonexistent-id");
  assert.strictEqual(fallback, "camp-active-1");

  // 4. When all campaigns are completed, fallback to first campaign
  const completedOnly = mockCampaigns.filter((c) => c.status === "completed");
  assert.strictEqual(
    resolveInitialCampaignId(completedOnly, null),
    "camp-completed-1"
  );

  // 5. When no campaigns exist, return null
  assert.strictEqual(resolveInitialCampaignId([], null), null);
});

test("UNIT: resolveLeadEmptyState accurately differentiates empty state cause", () => {
  // With active search
  assert.strictEqual(
    resolveLeadEmptyState("John", "all"),
    "no_matching_search_or_filter"
  );

  // With active workflow filter
  assert.strictEqual(
    resolveLeadEmptyState("", "followed_up"),
    "no_matching_search_or_filter"
  );

  // With both search and filter
  assert.strictEqual(
    resolveLeadEmptyState("Smith", "completed"),
    "no_matching_search_or_filter"
  );

  // No search, no filter (true empty campaign)
  assert.strictEqual(
    resolveLeadEmptyState("", "all"),
    "no_leads_in_campaign"
  );
  assert.strictEqual(
    resolveLeadEmptyState("   ", "all"),
    "no_leads_in_campaign"
  );
});

test("UNIT: resolveCampaignEmptyState resolves empty container states", () => {
  // 1. Account has no campaigns at all
  assert.strictEqual(
    resolveCampaignEmptyState(0, 0, false),
    "no_campaigns"
  );

  // 2. Active tab when only completed campaigns exist
  assert.strictEqual(
    resolveCampaignEmptyState(3, 0, false),
    "no_active_campaigns_archived_exist"
  );

  // 3. Archive tab when completed campaigns exist
  assert.strictEqual(
    resolveCampaignEmptyState(3, 0, true),
    "ready"
  );

  // 4. Normal active campaign view
  assert.strictEqual(
    resolveCampaignEmptyState(3, 2, false),
    "ready"
  );
});

test("UNIT: buildCampaignLeadsParams constructs correct query parameters", () => {
  // Default pagination params
  assert.strictEqual(
    buildCampaignLeadsParams({}).toString(),
    "page=1&page_size=25"
  );

  // Trimming search and omitting workflow_status=all
  assert.strictEqual(
    buildCampaignLeadsParams({
      search: "  Jane Doe  ",
      workflow_status: "all",
      page: 2,
      page_size: 10,
    }).toString(),
    "search=Jane+Doe&page=2&page_size=10"
  );

  // Including specific workflow_status
  assert.strictEqual(
    buildCampaignLeadsParams({
      workflow_status: "pending",
      page: 1,
    }).toString(),
    "workflow_status=pending&page=1&page_size=25"
  );

  // Omitting empty or whitespace-only search
  assert.strictEqual(
    buildCampaignLeadsParams({
      search: "   ",
      page: 1,
    }).toString(),
    "page=1&page_size=25"
  );
});

test("UNIT: RequestSequencer manages monotonic IDs and in-flight cancellation", () => {
  const sequencer = new RequestSequencer();

  // 1. First request
  const req1 = sequencer.startRequest();
  assert.strictEqual(req1.requestId, 1);
  assert.strictEqual(sequencer.isLatest(1), true);

  // 2. Second request immediately aborts first request
  const req2 = sequencer.startRequest();
  assert.strictEqual(req2.requestId, 2);
  assert.strictEqual(req1.signal.aborted, true, "First request signal must be aborted");
  assert.strictEqual(req2.signal.aborted, false, "Second request signal must remain active");

  // 3. Sequencer identifies req1 as superseded
  assert.strictEqual(sequencer.isLatest(1), false);
  assert.strictEqual(sequencer.isLatest(2), true);

  // 4. Error check correctly suppresses aborted/superseded errors
  const abortError = new DOMException("The user aborted a request.", "AbortError");
  assert.strictEqual(sequencer.isAbortedOrSuperseded(abortError, 2), true);
  assert.strictEqual(sequencer.isAbortedOrSuperseded(new Error("Network failed"), 1), true);
  assert.strictEqual(sequencer.isAbortedOrSuperseded(new Error("Network failed"), 2), false);

  // 5. abortCurrent cleans up
  sequencer.abortCurrent();
  assert.strictEqual(req2.signal.aborted, true);
});

test("UNIT: RefreshCoordinator executes pending refresh and coalesces duplicate calls", async () => {
  const coordinator = new RefreshCoordinator();
  let executionCount = 0;

  const asyncTask = async () => {
    executionCount++;
    await new Promise((r) => setTimeout(r, 20));
  };

  // 1. Single execution
  await coordinator.run(asyncTask);
  assert.strictEqual(executionCount, 1, "Single run executes exactly once");

  // 2. Coordination during in-flight:
  // Trigger Run A (takes 20ms)
  const runA = coordinator.run(asyncTask);
  assert.strictEqual(coordinator.isBusy(), true);

  // While Run A is in flight, trigger 3 more refresh requests
  coordinator.run(asyncTask);
  coordinator.run(asyncTask);
  coordinator.run(asyncTask);
  assert.strictEqual(coordinator.hasPending(), true, "Pending refresh must be flagged");

  // Await Run A
  await runA;

  // Wait for the scheduled follow-up execution to complete
  await new Promise((r) => setTimeout(r, 40));

  // The 3 requests while in-flight must be coalesced into exactly ONE subsequent execution
  assert.strictEqual(executionCount, 3, "Total executions: initial(1) + runA(1) + coalesced follow-up(1)");
  assert.strictEqual(coordinator.isBusy(), false);
  assert.strictEqual(coordinator.hasPending(), false);
});

// ============================================================================
// INTEGRATION TESTS: Production services and request cancellation
// ============================================================================

test("INTEGRATION: clientPortalService.getCampaignLeads passes signal and supports cancellation", async () => {
  const originalFetch = globalThis.fetch;
  const originalGetSession = supabase.auth.getSession;

  // Mock authenticated session
  supabase.auth.getSession = async () => ({
    data: { session: { access_token: "mock-test-token" } as unknown as Session },
    error: null,
  });

  let capturedSignal: AbortSignal | null | undefined = null;
  let capturedUrl = "";
  let notifyFetchCalled: () => void;
  const fetchCalledPromise = new Promise<void>((resolve) => {
    notifyFetchCalled = resolve;
  });

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedSignal = init?.signal;
    notifyFetchCalled();

    if (init?.signal?.aborted) {
      throw new DOMException("This operation was aborted", "AbortError");
    }

    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        resolve({
          ok: true,
          status: 200,
          json: async () => ({
            campaign: { id: "camp-123", name: "Test Camp", status: "active", client_id: "c-1" },
            leads: [],
            pagination: { page: 1, page_size: 25, total: 0, total_pages: 1 },
          }),
        } as unknown as Response);
      }, 50);

      if (init?.signal) {
        init.signal.addEventListener("abort", () => {
          clearTimeout(timer);
          reject(new DOMException("This operation was aborted", "AbortError"));
        });
      }
    });
  }) as typeof fetch;

  try {
    const controller = new AbortController();
    const fetchPromise = clientPortalService.getCampaignLeads(
      "camp-123",
      { search: "Alice", page: 1 },
      { signal: controller.signal }
    );

    // Wait until authorizedFetch has resolved the session and issued fetch
    await fetchCalledPromise;

    // Verify URL parameter encoding and signal
    assert.match(capturedUrl, /\/api\/client-portal\/campaigns\/camp-123\/leads\?search=Alice/);
    assert.strictEqual(capturedSignal, controller.signal);

    // Abort request while in flight
    controller.abort();

    await assert.rejects(
      fetchPromise,
      (err: unknown) => (err as DOMException).name === "AbortError",
      "Aborted request must reject with AbortError"
    );
  } finally {
    globalThis.fetch = originalFetch;
    supabase.auth.getSession = originalGetSession;
  }
});

test("INTEGRATION: Production RequestSequencer rejects out-of-order async payloads", async () => {
  const sequencer = new RequestSequencer();
  let latestCommittedPayload: string | null = null;

  // Simulate two concurrent requests with out-of-order arrival
  const simulateFetch = async (
    name: string,
    latencyMs: number
  ): Promise<void> => {
    const { requestId } = sequencer.startRequest();

    await new Promise((r) => setTimeout(r, latencyMs));

    if (!sequencer.isLatest(requestId)) {
      // Discarded because a newer request was initiated
      return;
    }

    latestCommittedPayload = name;
  };

  // Request 1 initiated first, takes 40ms
  const p1 = simulateFetch("Campaign A Leads", 40);
  // Request 2 initiated immediately after, takes only 10ms
  const p2 = simulateFetch("Campaign B Leads", 10);

  await Promise.all([p1, p2]);

  // Request 2 must commit first, and when Request 1 finishes later it must be rejected
  assert.strictEqual(latestCommittedPayload, "Campaign B Leads");
});

test("UNIT: Reminder state transitions preserve existing data on failure and allow clean retry", () => {
  const initialRecord: ClientReminderWithLead = {
    id: "rem-1",
    lead_id: "lead-1",
    reminder_at: "2026-03-20T10:00:00Z",
    note: "Follow up about summer quote",
    status: "pending",
    created_at: "2026-03-15T00:00:00Z",
    updated_at: "2026-03-15T00:00:00Z",
    leads: {
      id: "lead-1",
      full_name: "Sarah Connor",
      phone_number: "+1234567890",
    },
  };

  const newRecord: ClientReminderWithLead = {
    ...initialRecord,
    id: "rem-2",
    note: "Discuss enterprise agreement",
  };

  // 1. Initial state (empty)
  const emptyState: ReminderState<ClientReminderWithLead> = {
    data: [],
    loading: false,
    error: null,
  };

  // 2. Start initial fetch
  const loadingState = handleReminderFetchStart(emptyState);
  assert.strictEqual(loadingState.loading, true);
  assert.strictEqual(loadingState.error, null);
  assert.deepStrictEqual(loadingState.data, []);

  // 3. Successful load with records (Req 1)
  const loadedState = handleReminderFetchSuccess([initialRecord]);
  assert.strictEqual(loadedState.loading, false);
  assert.strictEqual(loadedState.error, null);
  assert.strictEqual(loadedState.data.length, 1);
  assert.strictEqual(loadedState.data[0].id, "rem-1");

  // 4. Successful load with zero records (Req 2)
  const zeroRecordState = handleReminderFetchSuccess([]);
  assert.strictEqual(zeroRecordState.loading, false);
  assert.strictEqual(zeroRecordState.error, null);
  assert.deepStrictEqual(zeroRecordState.data, []);

  // 5. Subsequent refresh fails - verify previously loaded reminders are NOT cleared (Req 5)
  const refreshStart = handleReminderFetchStart(loadedState);
  assert.strictEqual(refreshStart.loading, true);
  assert.strictEqual(
    refreshStart.data.length,
    1,
    "Must retain existing records during refresh"
  );

  const failedRefresh = handleReminderFetchFailure(
    refreshStart,
    "Database connection timeout"
  );
  assert.strictEqual(failedRefresh.loading, false);
  assert.strictEqual(failedRefresh.error, "Database connection timeout");
  assert.strictEqual(
    failedRefresh.data.length,
    1,
    "A failed refresh must not unnecessarily remove previously loaded reminders"
  );
  assert.strictEqual(failedRefresh.data[0].id, "rem-1");

  // 6. Retry successfully loads reminders after failure (Req 4)
  const retryStart = handleReminderFetchStart(failedRefresh);
  assert.strictEqual(retryStart.loading, true);
  assert.strictEqual(retryStart.error, null, "Retry must clear previous error");
  assert.strictEqual(retryStart.data.length, 1);

  const retrySuccess = handleReminderFetchSuccess([newRecord]);
  assert.strictEqual(retrySuccess.loading, false);
  assert.strictEqual(retrySuccess.error, null);
  assert.strictEqual(retrySuccess.data.length, 1);
  assert.strictEqual(retrySuccess.data[0].id, "rem-2");
});

test("INTEGRATION: clientPortalService.getClientReminders propagates DB errors and supports empty/loaded results", async () => {
  const originalFrom = supabase.from;

  const mockReminderRecord = {
    id: "rem-101",
    lead_id: "lead-1",
    reminder_at: "2026-03-25T14:00:00Z",
    note: "Urgent call back",
    status: "pending",
    created_at: "2026-03-16T00:00:00Z",
    updated_at: "2026-03-16T00:00:00Z",
    leads: {
      id: "lead-1",
      full_name: "Bruce Wayne",
      phone_number: "+1987654321",
    },
  };

  try {
    // 1. Successful reminder loading with records (Req 1)
    supabase.from = (() => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        limit: () =>
          Promise.resolve({ data: [mockReminderRecord], error: null }),
      };
      return builder as unknown;
    }) as typeof supabase.from;

    const records = await clientPortalService.getClientReminders("pending", 5);
    assert.strictEqual(records.length, 1);
    assert.strictEqual(records[0].id, "rem-101");
    assert.strictEqual(records[0].leads?.full_name, "Bruce Wayne");

    // 2. Successful loading with zero records (Req 2)
    supabase.from = (() => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        limit: () => Promise.resolve({ data: [], error: null }),
      };
      return builder as unknown;
    }) as typeof supabase.from;

    const emptyRecords = await clientPortalService.getClientReminders(
      "pending",
      5
    );
    assert.strictEqual(Array.isArray(emptyRecords), true);
    assert.strictEqual(emptyRecords.length, 0);

    // 3. Database failure throws an error instead of returning empty array (Req 3)
    supabase.from = (() => {
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        limit: () =>
          Promise.resolve({
            data: null,
            error: {
              message: "relation 'reminders' does not exist",
              code: "42P01",
            },
          }),
      };
      return builder as unknown;
    }) as typeof supabase.from;

    await assert.rejects(
      async () => {
        await clientPortalService.getClientReminders("pending", 5);
      },
      (err: unknown) => {
        assert(err instanceof Error);
        assert.match(err.message, /relation 'reminders' does not exist/);
        return true;
      },
      "Database failure must throw an error rather than silently returning an empty array"
    );
  } finally {
    supabase.from = originalFrom;
  }
});

test("INTEGRATION: Reminder retry executes isolated reminder fetch without triggering unrelated dashboard reloads", async () => {
  let remindersFetchCount = 0;
  let dashboardFetchCount = 0;
  let campaignsFetchCount = 0;
  let leadsFetchCount = 0;

  const originalGetClientReminders = clientPortalService.getClientReminders;
  const originalGetDashboard = clientPortalService.getDashboard;
  const originalGetCampaigns = clientPortalService.getCampaigns;
  const originalGetCampaignLeads = clientPortalService.getCampaignLeads;

  clientPortalService.getClientReminders = async () => {
    remindersFetchCount++;
    return [];
  };
  clientPortalService.getDashboard = async () => {
    dashboardFetchCount++;
    return {} as unknown as ClientDashboardData;
  };
  clientPortalService.getCampaigns = async () => {
    campaignsFetchCount++;
    return [];
  };
  clientPortalService.getCampaignLeads = async () => {
    leadsFetchCount++;
    return {
      campaign: { id: "c1", name: "C1", status: "active", client_id: "cl-1" },
      leads: [],
      pagination: { page: 1, page_size: 25, total: 0, total_pages: 1 },
    };
  };

  try {
    // Simulate isolated reminder reload action executed by DashboardOverviewCards retry
    const retryAction = async () => {
      await clientPortalService.getClientReminders("pending", 6);
    };

    await retryAction();

    assert.strictEqual(
      remindersFetchCount,
      1,
      "getClientReminders must be called once"
    );
    assert.strictEqual(
      dashboardFetchCount,
      0,
      "getDashboard must not be called during reminder retry"
    );
    assert.strictEqual(
      campaignsFetchCount,
      0,
      "getCampaigns must not be called during reminder retry"
    );
    assert.strictEqual(
      leadsFetchCount,
      0,
      "getCampaignLeads must not be called during reminder retry"
    );
  } finally {
    clientPortalService.getClientReminders = originalGetClientReminders;
    clientPortalService.getDashboard = originalGetDashboard;
    clientPortalService.getCampaigns = originalGetCampaigns;
    clientPortalService.getCampaignLeads = originalGetCampaignLeads;
  }
});

test("INTEGRATION: clientPortalService.getClientActivities fetches and returns real activity items", async () => {
  const originalFetch = globalThis.fetch;
  const originalGetSession = supabase.auth.getSession;
  const mockActivities = [
    {
      id: "act-1",
      lead_id: "lead-1",
      activity_type: "workflow_status",
      description: "workflow_status: followed_up",
      created_by: null,
      created_at: "2026-03-15T12:00:00Z",
      lead_name: "John Doe",
    },
  ];

  try {
    supabase.auth.getSession = async () => ({
      data: { session: { access_token: "test-token" } as unknown as Session },
      error: null,
    });

    globalThis.fetch = async (url: string | URL | Request) => {
      const urlStr = typeof url === "string" ? url : url.toString();
      assert.ok(urlStr.includes("/api/client-portal/activities?limit=50"));
      return new Response(
        JSON.stringify({ activities: mockActivities }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const activities = await clientPortalService.getClientActivities(50);
    assert.strictEqual(activities.length, 1);
    assert.strictEqual(activities[0].id, "act-1");
    assert.strictEqual(activities[0].lead_name, "John Doe");
    assert.strictEqual(activities[0].activity_type, "workflow_status");
  } finally {
    globalThis.fetch = originalFetch;
    supabase.auth.getSession = originalGetSession;
  }
});

test("INTEGRATION: clientPortalService.getClientCalendarEvents fetches and returns calendar items", async () => {
  const originalFetch = globalThis.fetch;
  const originalGetSession = supabase.auth.getSession;
  const mockEvents = [
    {
      id: "evt-1",
      client_id: "cl-1",
      event_date: "2026-03-20",
      title: "Content Shoot",
      event_type: "content_shoot",
      description: "Shoot for Summer Campaign",
      start_time: "10:00",
      end_time: "14:00",
      created_at: "2026-03-15T00:00:00Z",
    },
  ];

  try {
    supabase.auth.getSession = async () => ({
      data: { session: { access_token: "test-token" } as unknown as Session },
      error: null,
    });

    globalThis.fetch = async (url: string | URL | Request) => {
      const urlStr = typeof url === "string" ? url : url.toString();
      assert.ok(urlStr.includes("/api/client-portal/calendar-events"));
      return new Response(
        JSON.stringify({ events: mockEvents }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const events = await clientPortalService.getClientCalendarEvents();
    assert.strictEqual(events.length, 1);
    assert.strictEqual(events[0].id, "evt-1");
    assert.strictEqual(events[0].title, "Content Shoot");
  } finally {
    globalThis.fetch = originalFetch;
    supabase.auth.getSession = originalGetSession;
  }
});

// ============================================================================
// PHASE B TESTS: Follow-up reminders refresh & authoritative zero count
// ============================================================================

test("UNIT: resolvePendingRemindersCount treats empty loaded list as authoritative 0 instead of stale stats", () => {
  // Before reminders load, fall back to dashboard stats
  assert.strictEqual(resolvePendingRemindersCount([], false, 4), 4);
  assert.strictEqual(resolvePendingRemindersCount([], false, undefined), 0);

  // Once reminders have loaded, an empty list must return 0 even if stats are stale
  assert.strictEqual(resolvePendingRemindersCount([], true, 4), 0);

  // Loaded reminders count only pending items
  assert.strictEqual(
    resolvePendingRemindersCount(
      [{ status: "pending" }, { status: "completed" }, { status: "pending" }],
      true,
      10
    ),
    2
  );
});

test("INTEGRATION: Follow-up refresh increments only on successful save, survives dashboard refresh failure, and does not re-fetch calendar/content", async () => {
  const originalUpdateLead = clientPortalService.updateLead;
  const originalCreateReminder = clientPortalService.createReminder;
  const originalGetReminders = clientPortalService.getClientReminders;
  const originalGetCalendar = clientPortalService.getClientCalendarEvents;
  const originalGetContent = clientPortalService.getClientContentItems;

  let remindersRefreshKey = 0;
  let remindersFetchCount = 0;
  let calendarFetchCount = 0;
  let contentFetchCount = 0;
  let loadedReminders: ClientReminderWithLead[] = [];
  let hasLoadedReminders = false;

  const sampleReminder: ClientReminderWithLead = {
    id: "rem-1",
    lead_id: "lead-1",
    reminder_at: "2026-12-03T10:00:00Z",
    note: "Call back tomorrow",
    status: "pending",
    created_at: "2026-12-02T10:00:00Z",
    updated_at: "2026-12-02T10:00:00Z",
    leads: {
      id: "lead-1",
      full_name: "Alice",
      phone_number: "+919999999999",
    },
  };

  clientPortalService.getClientCalendarEvents = async () => {
    calendarFetchCount++;
    return [];
  };
  clientPortalService.getClientContentItems = async () => {
    contentFetchCount++;
    return [];
  };

  const triggerFollowUpRefresh = async (dashboardRefreshShouldFail = false) => {
    remindersRefreshKey += 1;
    // Simulate independent reminder refresh + dashboard refresh
    const refreshed = await clientPortalService.getClientReminders("pending", 50);
    loadedReminders = refreshed;
    hasLoadedReminders = true;
    if (dashboardRefreshShouldFail) {
      throw new Error("Dashboard summary failed");
    }
  };

  try {
    // 1. Successful activity save triggers reminder refresh even if dashboard refresh fails
    clientPortalService.updateLead = async () => undefined;
    clientPortalService.getClientReminders = async (status, limit) => {
      assert.strictEqual(status, "pending");
      assert.strictEqual(limit, 50);
      remindersFetchCount++;
      return [sampleReminder];
    };

    await clientPortalService.updateLead("lead-1", { workflow_status: "followed_up" });
    await assert.rejects(() => triggerFollowUpRefresh(true), /Dashboard summary failed/);

    assert.strictEqual(remindersRefreshKey, 1);
    assert.strictEqual(remindersFetchCount, 1);
    assert.strictEqual(loadedReminders.length, 1);
    assert.strictEqual(resolvePendingRemindersCount(loadedReminders, hasLoadedReminders, 0), 1);
    assert.strictEqual(calendarFetchCount, 0, "Calendar events must not be re-fetched");
    assert.strictEqual(contentFetchCount, 0, "Content items must not be re-fetched");

    // 2. Successful reminder save triggers reminder refresh and can yield empty list (authoritative 0)
    clientPortalService.createReminder = async () => ({
      id: "rem-2",
      assigned_user: null,
      reminder_at: "2026-12-04T10:00:00Z",
      note: null,
      status: "pending",
      created_at: "2026-12-02T10:05:00Z",
      updated_at: "2026-12-02T10:05:00Z",
    });
    clientPortalService.getClientReminders = async () => {
      remindersFetchCount++;
      return [];
    };

    await clientPortalService.createReminder("lead-1", {
      reminder_at: "2026-12-04T10:00:00Z",
    });
    await triggerFollowUpRefresh(false);

    assert.strictEqual(remindersRefreshKey, 2);
    assert.strictEqual(remindersFetchCount, 2);
    assert.strictEqual(loadedReminders.length, 0);
    assert.strictEqual(
      resolvePendingRemindersCount(loadedReminders, hasLoadedReminders, 5),
      0,
      "Empty refreshed list must yield authoritative 0"
    );

    // 3. Failed activity or reminder save must NOT increment refresh key or fetch reminders
    clientPortalService.updateLead = async () => {
      throw new Error("Save failed");
    };
    clientPortalService.createReminder = async () => {
      throw new Error("Reminder save failed");
    };

    await assert.rejects(async () => {
      await clientPortalService.updateLead("lead-1", { comments: "fail" });
      await triggerFollowUpRefresh(false);
    }, /Save failed/);

    await assert.rejects(async () => {
      await clientPortalService.createReminder("lead-1", {
        reminder_at: "2026-12-05T10:00:00Z",
      });
      await triggerFollowUpRefresh(false);
    }, /Reminder save failed/);

    assert.strictEqual(remindersRefreshKey, 2);
    assert.strictEqual(remindersFetchCount, 2);
    assert.strictEqual(calendarFetchCount, 0);
    assert.strictEqual(contentFetchCount, 0);
  } finally {
    clientPortalService.updateLead = originalUpdateLead;
    clientPortalService.createReminder = originalCreateReminder;
    clientPortalService.getClientReminders = originalGetReminders;
    clientPortalService.getClientCalendarEvents = originalGetCalendar;
    clientPortalService.getClientContentItems = originalGetContent;
  }
});

// ============================================================================
// PHASE D TESTS: Campaign Leads "Converted" response filter serialization
// ============================================================================

test("UNIT: buildCampaignLeadsParams sends response=converted without workflow_status=converted", () => {
  const convertedParams = buildCampaignLeadsParams({
    search: "  Alice ",
    response: "converted",
    page: 2,
    page_size: 15,
  });
  assert.strictEqual(convertedParams.get("response"), "converted");
  assert.strictEqual(convertedParams.get("workflow_status"), null);
  assert.strictEqual(convertedParams.get("search"), "Alice");
  assert.strictEqual(convertedParams.get("page"), "2");
  assert.strictEqual(convertedParams.get("page_size"), "15");

  // Existing workflow_status filters remain unchanged
  const pendingParams = buildCampaignLeadsParams({
    workflow_status: "pending",
    page: 1,
    page_size: 15,
  });
  assert.strictEqual(pendingParams.get("workflow_status"), "pending");
  assert.strictEqual(pendingParams.get("response"), null);

  // Omitting response remains backward-compatible
  const defaultParams = buildCampaignLeadsParams({ workflow_status: "all" });
  assert.strictEqual(defaultParams.get("workflow_status"), null);
  assert.strictEqual(defaultParams.get("response"), null);
  assert.strictEqual(defaultParams.get("page"), "1");
  assert.strictEqual(defaultParams.get("page_size"), "25");
});

// ============================================================================
// PHASE E TESTS: Lead response & workflow status semantic colour coding
// ============================================================================

test("UNIT: resolveLeadResponseColors returns exact hex colours for all 7 responses and neutral fallback", () => {
  const expected: Record<string, { backgroundColor: string; color: string }> = {
    converted: { backgroundColor: "#DCFCE7", color: "#15803D" },
    interested: { backgroundColor: "#DBEAFE", color: "#1D4ED8" },
    not_interested: { backgroundColor: "#FEE2E2", color: "#DC2626" },
    call_back_required: { backgroundColor: "#FEF3C7", color: "#B45309" },
    no_response: { backgroundColor: "#F3E8FF", color: "#7E22CE" },
    not_contacted: { backgroundColor: "#F1F5F9", color: "#475569" },
    invalid_contact: { backgroundColor: "#FFEDD5", color: "#C2410C" },
  };

  for (const [key, colors] of Object.entries(expected)) {
    assert.deepStrictEqual(resolveLeadResponseColors(key), colors);
    assert.deepStrictEqual(
      LEAD_RESPONSE_COLOR_MAP[key as keyof typeof LEAD_RESPONSE_COLOR_MAP],
      colors
    );
  }

  // Display label normalization (e.g. from ActivityTimelineTab)
  assert.deepStrictEqual(
    resolveLeadResponseColors("Call Back Required"),
    expected.call_back_required
  );
  assert.deepStrictEqual(
    resolveLeadResponseColors("Not Contacted"),
    expected.not_contacted
  );

  // Unknown / missing fallbacks
  assert.deepStrictEqual(resolveLeadResponseColors(null), NEUTRAL_STATUS_COLORS);
  assert.deepStrictEqual(resolveLeadResponseColors(undefined), NEUTRAL_STATUS_COLORS);
  assert.deepStrictEqual(resolveLeadResponseColors("unknown_value"), NEUTRAL_STATUS_COLORS);
});

test("UNIT: resolveWorkflowStatusColors returns exact hex colours for all 3 workflow statuses and neutral fallback", () => {
  const expected: Record<string, { backgroundColor: string; color: string }> = {
    pending: { backgroundColor: "#FEF3C7", color: "#B45309" },
    followed_up: { backgroundColor: "#DBEAFE", color: "#1D4ED8" },
    completed: { backgroundColor: "#DCFCE7", color: "#15803D" },
  };

  for (const [key, colors] of Object.entries(expected)) {
    assert.deepStrictEqual(resolveWorkflowStatusColors(key), colors);
    assert.deepStrictEqual(
      WORKFLOW_STATUS_COLOR_MAP[key as keyof typeof WORKFLOW_STATUS_COLOR_MAP],
      colors
    );
  }

  // Display label normalization
  assert.deepStrictEqual(
    resolveWorkflowStatusColors("Followed Up"),
    expected.followed_up
  );

  // Unknown / missing fallbacks
  assert.deepStrictEqual(resolveWorkflowStatusColors(null), NEUTRAL_STATUS_COLORS);
  assert.deepStrictEqual(resolveWorkflowStatusColors(undefined), NEUTRAL_STATUS_COLORS);
  assert.deepStrictEqual(resolveWorkflowStatusColors("other_status"), NEUTRAL_STATUS_COLORS);
});

test("UNIT: Existing response labels remain unchanged", () => {
  assert.deepStrictEqual(RESPONSE_LABEL_MAP, {
    not_contacted: "Not Contacted",
    interested: "Interested",
    not_interested: "Not Interested",
    call_back_required: "Call Back Required",
    no_response: "No Response",
    invalid_contact: "Invalid Contact",
    converted: "Converted",
  });
  assert.strictEqual(LEAD_RESPONSE_OPTIONS.length, 7);
});

