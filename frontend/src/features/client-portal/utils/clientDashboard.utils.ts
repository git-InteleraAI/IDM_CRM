import type { ClientCampaign } from "../types/clientPortal.types";

/**
 * Returns today's date formatted as YYYY-MM-DD in the Indian Standard Time (IST / Asia/Kolkata) timezone.
 */
export function getTodayDateStringIST(referenceDate: Date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Kolkata",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(referenceDate);
}

/**
 * Validates whether a Call Done Date string (YYYY-MM-DD) is allowed.
 * Business Rule: A client must not be able to enter a Call Done Date earlier than the current date in IST.
 * Empty or null values are valid (representing clearing the date).
 */
export function isValidCallDoneDate(
  dateString?: string | null,
  referenceDate: Date = new Date()
): boolean {
  if (!dateString || !dateString.trim()) {
    return true; // Clearing date is permitted
  }
  const trimmed = dateString.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(trimmed)) {
    return false;
  }
  const todayStr = getTodayDateStringIST(referenceDate);
  return trimmed >= todayStr;
}

/**
 * Resolves a commitment metric safely.
 * Returns the valid non-negative number if specified.
 * Preserves 0 as a valid commitment.
 * Returns null if missing, undefined, or null.
 */
export function resolveCommitment(commitment?: number | null): number | null {
  if (typeof commitment === "number" && !Number.isNaN(commitment) && commitment >= 0) {
    return commitment;
  }
  return null;
}

/**
 * Calculates progress percentage (0 - 100) safely.
 * When commitment is 0 or unassigned, returns 100 if actual > 0, else 0.
 */
export function calculateProgressPercent(
  actual: number,
  commitment?: number | null
): number {
  const safeActual = Math.max(0, typeof actual === "number" && !Number.isNaN(actual) ? actual : 0);
  const resolved = resolveCommitment(commitment);

  if (resolved === null || resolved === 0) {
    return safeActual > 0 ? 100 : 0;
  }
  return Math.min(100, Math.round((safeActual / resolved) * 100));
}

export interface FormattedProgress {
  actual: number;
  commitment: number | null;
  commitmentDisplay: string;
  progressPercent: number;
  progressLabel: string;
}

/**
 * Formats commitment progress in the "Actual / Commitment" standard format.
 * Preserves 0 commitments explicitly as "0" without falling back to alternate metrics.
 * Displays "—" when commitment is genuinely unassigned (null/undefined).
 */
export function formatCommitmentProgress(
  actual: number,
  commitment?: number | null
): FormattedProgress {
  const safeActual = Math.max(0, typeof actual === "number" && !Number.isNaN(actual) ? actual : 0);
  const resolved = resolveCommitment(commitment);
  const commitmentDisplay = resolved !== null ? String(resolved) : "—";
  const progressPercent = calculateProgressPercent(safeActual, resolved);
  const progressLabel = `${safeActual} / ${commitmentDisplay}`;

  return {
    actual: safeActual,
    commitment: resolved,
    commitmentDisplay,
    progressPercent,
    progressLabel,
  };
}

/**
 * Formats an onboarding date string (e.g. "2026-03-15") into "DD Month YYYY" (e.g. "15 March 2026").
 * Falls back safely if the value is missing or unparseable.
 */
export function formatOnboardingDate(dateStr?: string | null): string {
  if (!dateStr || !dateStr.trim()) return "Recent";
  try {
    const d = new Date(dateStr);
    if (isNaN(d.getTime())) return dateStr;
    const day = String(d.getUTCDate()).padStart(2, "0");
    const month = d.toLocaleDateString("en-US", {
      month: "long",
      timeZone: "UTC",
    });
    const year = d.getUTCFullYear();
    return `${day} ${month} ${year}`;
  } catch {
    return dateStr;
  }
}

/**
 * Resolves the campaign to be selected on initial load or list refresh.
 * Preserves the current selection if valid.
 * Otherwise picks the first active campaign, falling back to the first available campaign.
 */
export function resolveInitialCampaignId(
  campaigns: ClientCampaign[],
  currentSelectedId: string | null
): string | null {
  if (currentSelectedId && campaigns.some((c) => c.id === currentSelectedId)) {
    return currentSelectedId;
  }
  const firstActive = campaigns.find((c) => c.status === "active");
  if (firstActive) {
    return firstActive.id;
  }
  return campaigns.length > 0 ? campaigns[0].id : null;
}

export type LeadEmptyStateType =
  | "no_matching_search_or_filter"
  | "no_leads_in_campaign";

/**
 * Distinguishes whether an empty lead list is due to active filters or an empty campaign.
 */
export function resolveLeadEmptyState(
  search: string,
  workflowFilter: string
): LeadEmptyStateType {
  if (search.trim() !== "" || (workflowFilter && workflowFilter !== "all")) {
    return "no_matching_search_or_filter";
  }
  return "no_leads_in_campaign";
}

export type CampaignEmptyStateType =
  | "no_campaigns"
  | "no_active_campaigns_archived_exist"
  | "ready";

/**
 * Resolves the campaign container state (no campaigns assigned, only archived campaigns, or ready).
 */
export function resolveCampaignEmptyState(
  totalCampaigns: number,
  activeCampaigns: number,
  isArchiveView: boolean
): CampaignEmptyStateType {
  if (totalCampaigns === 0) {
    return "no_campaigns";
  }
  if (!isArchiveView && activeCampaigns === 0 && totalCampaigns > 0) {
    return "no_active_campaigns_archived_exist";
  }
  return "ready";
}

/**
 * Manages request sequencing, request IDs, and in-flight cancellation for async tasks.
 */
export class RequestSequencer {
  private latestRequestId = 0;
  private currentAbortController: AbortController | null = null;

  startRequest(): { requestId: number; signal: AbortSignal } {
    if (this.currentAbortController) {
      this.currentAbortController.abort();
    }
    const controller = new AbortController();
    this.currentAbortController = controller;
    const requestId = ++this.latestRequestId;
    return { requestId, signal: controller.signal };
  }

  isLatest(requestId: number): boolean {
    return requestId === this.latestRequestId;
  }

  isAbortedOrSuperseded(error: unknown, requestId: number): boolean {
    if (requestId !== this.latestRequestId) {
      return true;
    }
    if (
      (error instanceof DOMException && error.name === "AbortError") ||
      (typeof error === "object" &&
        error !== null &&
        "name" in error &&
        (error as { name: string }).name === "AbortError")
    ) {
      return true;
    }
    return false;
  }

  abortCurrent(): void {
    if (this.currentAbortController) {
      this.currentAbortController.abort();
      this.currentAbortController = null;
    }
  }

  getLatestRequestId(): number {
    return this.latestRequestId;
  }
}

/**
 * Ensures that background or post-update refreshes are not silently discarded
 * when a request is already running, coalescing multiple requests and preventing
 * infinite loops.
 */
export class RefreshCoordinator {
  private isExecuting = false;
  private hasPendingRefresh = false;

  isBusy(): boolean {
    return this.isExecuting;
  }

  hasPending(): boolean {
    return this.hasPendingRefresh;
  }

  async run(action: () => Promise<void>): Promise<void> {
    if (this.isExecuting) {
      this.hasPendingRefresh = true;
      return;
    }

    this.isExecuting = true;
    this.hasPendingRefresh = false;

    try {
      await action();
    } finally {
      this.isExecuting = false;

      if (this.hasPendingRefresh) {
        this.hasPendingRefresh = false;
        // Schedule next execution to avoid recursion stack overflow
        void this.run(action);
      }
    }
  }
}

export interface ReminderState<T> {
  data: T[];
  loading: boolean;
  error: string | null;
}

/**
 * Pure transition helper: transitions reminder state to loading while preserving existing data.
 */
export function handleReminderFetchStart<T>(
  prev: ReminderState<T>
): ReminderState<T> {
  return {
    ...prev,
    loading: true,
    error: null,
  };
}

/**
 * Pure transition helper: transitions reminder state on successful fetch.
 */
export function handleReminderFetchSuccess<T>(
  data: T[]
): ReminderState<T> {
  return {
    data,
    loading: false,
    error: null,
  };
}

/**
 * Pure transition helper: transitions reminder state on failure, preserving previously loaded data.
 */
export function handleReminderFetchFailure<T>(
  prev: ReminderState<T>,
  errorMessage: string
): ReminderState<T> {
  return {
    data: prev.data,
    loading: false,
    error: errorMessage,
  };
}

/**
 * Resolves the authoritative pending reminders count.
 * Once reminders have loaded successfully, an empty list is authoritative (0)
 * and never falls back to potentially stale dashboard stats.
 */
export function resolvePendingRemindersCount(
  reminders: ReadonlyArray<{ status: string }>,
  hasLoadedReminders: boolean,
  fallbackStatsCount?: number | null
): number {
  if (hasLoadedReminders) {
    return reminders.filter((r) => r.status === "pending").length;
  }
  return fallbackStatsCount ?? 0;
}
