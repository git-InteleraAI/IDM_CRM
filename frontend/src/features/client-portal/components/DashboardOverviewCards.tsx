import React from "react";
import type { ClientReminderWithLead } from "../types/clientPortal.types";

interface DashboardOverviewCardsProps {
  reminders: ClientReminderWithLead[];
  loadingReminders: boolean;
  remindersError?: string | null;
  onRetryReminders?: () => void;
  onNavigateToCampaigns: () => void;
  onOpenComingSoon: (featureName: string) => void;
}

export const DashboardOverviewCards: React.FC<DashboardOverviewCardsProps> = ({
  reminders,
  loadingReminders,
  remindersError = null,
  onRetryReminders,
  onNavigateToCampaigns,
  onOpenComingSoon,
}) => {
  const [currentTime, setCurrentTime] = React.useState<number>(0);

  React.useEffect(() => {
    let isMounted = true;
    const timer = setTimeout(() => {
      if (isMounted) {
        setCurrentTime(Date.now());
      }
    }, 0);
    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [reminders]);

  const formatReminderDate = (isoString: string): string => {
    try {
      return new Date(isoString).toLocaleString(undefined, {
        dateStyle: "short",
        timeStyle: "short",
      });
    } catch {
      return isoString;
    }
  };

  return (
    <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
      {/* 1. Shoot Status Card (Phase 2 Coming Soon) */}
      <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300">
        <div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-slate-100 text-slate-700">
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
                  />
                </svg>
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Shoot Status
                </h3>
                <p className="text-2xs text-slate-400">
                  Monthly Shoot Schedule & Execution
                </p>
              </div>
            </div>

            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-2xs font-bold uppercase tracking-wider text-slate-600">
              Coming Soon
            </span>
          </div>

          <div className="my-5 rounded-xl border border-slate-100 bg-slate-50/70 p-4 text-center">
            <p className="text-xs font-semibold text-slate-700">
              Multi-Shoot Calendar & Milestone Tracking
            </p>
            <p className="mt-1 text-2xs text-slate-500 max-w-sm mx-auto">
              Supports multiple production shoots per month. Individual shoot dates
              and live status (Pending or Completed) will be managed here in Phase 2.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <span className="text-2xs text-slate-400">
            Phase 2: Shoot Operations
          </span>
          <button
            type="button"
            onClick={() => onOpenComingSoon("Shoot Management")}
            className="text-2xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            Learn more &rarr;
          </button>
        </div>
      </div>

      {/* 2. Reels Status Card (Phase 3 Coming Soon) */}
      <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300">
        <div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-purple-50 text-purple-700">
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M7 4v16M17 4v16M3 8h4m10 0h4M3 12h18M3 16h4m10 0h4M4 20h16a1 1 0 001-1V5a1 1 0 00-1-1H4a1 1 0 00-1 1v14a1 1 0 001 1z"
                  />
                </svg>
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Reels Status
                </h3>
                <p className="text-2xs text-slate-400">
                  Short-form Video Pipeline
                </p>
              </div>
            </div>

            <span className="rounded-full bg-purple-50 px-2 py-0.5 text-2xs font-bold uppercase tracking-wider text-purple-700">
              Coming Soon
            </span>
          </div>

          <div className="my-5 rounded-xl border border-purple-50 bg-purple-50/30 p-4 text-center">
            <p className="text-xs font-semibold text-purple-900">
              4-Stage Reels Workflow
            </p>
            <p className="mt-1 text-2xs text-purple-700/80 max-w-sm mx-auto">
              Tracks video commitments across: Pending &rarr; Editing &rarr; Review &rarr; Uploaded.
              Uploaded records retain their published live Instagram/Facebook URLs.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <span className="text-2xs text-slate-400">
            Phase 3: Creative Deliverables
          </span>
          <button
            type="button"
            onClick={() => onOpenComingSoon("Reels Management")}
            className="text-2xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            Learn more &rarr;
          </button>
        </div>
      </div>

      {/* 3. Posts Status Card (Phase 3 Coming Soon) */}
      <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300">
        <div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-blue-50 text-blue-700">
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Posts Status
                </h3>
                <p className="text-2xs text-slate-400">
                  Static & Carousel Content
                </p>
              </div>
            </div>

            <span className="rounded-full bg-blue-50 px-2 py-0.5 text-2xs font-bold uppercase tracking-wider text-blue-700">
              Coming Soon
            </span>
          </div>

          <div className="my-5 rounded-xl border border-blue-50 bg-blue-50/30 p-4 text-center">
            <p className="text-xs font-semibold text-blue-900">
              Content Production & Approvals
            </p>
            <p className="mt-1 text-2xs text-blue-700/80 max-w-sm mx-auto">
              Tracks static posts and carousels: Pending &rarr; Editing &rarr; Review &rarr; Uploaded.
              Approved creatives will link directly to their published live posts.
            </p>
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <span className="text-2xs text-slate-400">
            Phase 3: Creative Deliverables
          </span>
          <button
            type="button"
            onClick={() => onOpenComingSoon("Posts Management")}
            className="text-2xs font-semibold text-slate-700 hover:text-slate-900 cursor-pointer"
          >
            Learn more &rarr;
          </button>
        </div>
      </div>

      {/* 4. Lead Reminders Card (Active & Dedicated to Lead Follow-ups ONLY) */}
      <div className="flex flex-col justify-between rounded-2xl border border-slate-200 bg-white p-5 shadow-xs transition hover:border-slate-300">
        <div>
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-50 text-amber-700">
                <svg
                  className="h-4 w-4"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              </div>
              <div>
                <h3 className="text-sm font-bold text-slate-900">
                  Lead Follow-up Reminders
                </h3>
                <p className="text-2xs text-slate-400">
                  Prospective Client Follow-ups Only
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2">
              {remindersError && (
                <span className="rounded-full bg-red-100 px-2 py-0.5 text-2xs font-semibold text-red-700">
                  Sync Failed
                </span>
              )}
              <span className="rounded-full bg-amber-100 px-2 py-0.5 text-2xs font-bold text-amber-800 tabular-nums">
                {reminders.length} Pending
              </span>
            </div>
          </div>

          <div className="my-4">
            {loadingReminders && reminders.length === 0 ? (
              <div className="py-6 text-center text-xs text-slate-400">
                <div className="h-5 w-5 mx-auto animate-spin rounded-full border-2 border-amber-500 border-t-transparent mb-2" />
                <span>Loading follow-up reminders...</span>
              </div>
            ) : remindersError && reminders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-red-200 bg-red-50/40 p-5 text-center">
                <div className="mx-auto flex h-8 w-8 items-center justify-center rounded-lg bg-red-100 text-red-600 mb-2">
                  <svg
                    className="h-4 w-4"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                    />
                  </svg>
                </div>
                <p className="text-xs font-semibold text-slate-800">
                  Failed to load reminders
                </p>
                <p className="mt-0.5 text-2xs text-slate-500 max-w-xs mx-auto">
                  {remindersError}
                </p>
                {onRetryReminders && (
                  <button
                    type="button"
                    onClick={onRetryReminders}
                    disabled={loadingReminders}
                    className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 border border-slate-200 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
                  >
                    {loadingReminders ? "Retrying..." : "Retry"}
                  </button>
                )}
              </div>
            ) : reminders.length === 0 ? (
              <div className="rounded-xl border border-dashed border-slate-200 p-6 text-center">
                <svg
                  className="mx-auto h-6 w-6 text-slate-300"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <p className="mt-2 text-xs font-semibold text-slate-700">
                  No pending lead follow-ups
                </p>
                <p className="mt-0.5 text-2xs text-slate-400">
                  Schedule follow-ups on campaign leads to track calls here.
                </p>
              </div>
            ) : (
              <div className="space-y-2">
                {remindersError && (
                  <div className="flex items-center justify-between rounded-lg bg-red-50 px-2.5 py-1.5 text-2xs text-red-700 border border-red-100">
                    <span>Failed to refresh reminders.</span>
                    {onRetryReminders && (
                      <button
                        type="button"
                        onClick={onRetryReminders}
                        disabled={loadingReminders}
                        className="font-semibold underline hover:text-red-800 cursor-pointer"
                      >
                        {loadingReminders ? "Retrying..." : "Retry"}
                      </button>
                    )}
                  </div>
                )}
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {reminders.map((rem) => {
                  const isOverdue =
                    currentTime > 0 &&
                    new Date(rem.reminder_at).getTime() < currentTime;

                  return (
                    <div
                      key={rem.id}
                      className={`flex items-start justify-between rounded-xl p-2.5 text-xs border ${
                        isOverdue
                          ? "bg-red-50/50 border-red-200"
                          : "bg-slate-50 border-slate-100"
                      }`}
                    >
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-slate-900">
                            {rem.leads?.full_name || "Lead"}
                          </span>
                          {rem.leads?.phone_number && (
                            <span className="text-2xs text-slate-400">
                              &bull; {rem.leads.phone_number}
                            </span>
                          )}
                          {isOverdue && (
                            <span className="rounded bg-red-100 px-1 py-0.2 text-3xs font-bold text-red-700 uppercase">
                              Overdue
                            </span>
                          )}
                        </div>
                        {rem.note && (
                          <p className="mt-0.5 text-2xs text-slate-500 truncate max-w-[240px]">
                            {rem.note}
                          </p>
                        )}
                      </div>

                      <span className="text-2xs font-medium text-slate-500 whitespace-nowrap ml-2">
                        {formatReminderDate(rem.reminder_at)}
                      </span>
                    </div>
                  );
                })}
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="flex items-center justify-between border-t border-slate-100 pt-3">
          <span className="text-2xs text-slate-400">
            Lead CRM follow-ups
          </span>
          <button
            type="button"
            onClick={onNavigateToCampaigns}
            className="text-2xs font-semibold text-amber-700 hover:text-amber-800 cursor-pointer"
          >
            Manage Campaign Leads &rarr;
          </button>
        </div>
      </div>
    </div>
  );
};
