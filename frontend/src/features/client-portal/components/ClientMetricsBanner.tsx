import React, { useState } from "react";
import type {
  ClientCalendarEventItem,
  ClientCampaign,
  ClientDashboardStats,
  ClientReminderWithLead,
} from "../types/clientPortal.types.ts";
import { clientPortalService } from "../services/clientPortal.service.ts";

interface ClientMetricsBannerProps {
  stats?: ClientDashboardStats;
  campaigns?: ClientCampaign[];
  reminders?: ClientReminderWithLead[];
  calendarEvents?: ClientCalendarEventItem[];
  onNavigateToCampaigns?: () => void;
  onSelectCampaign?: (id: string) => void;
}

type ActiveMetricModal =
  | "campaigns"
  | "leads"
  | "reels"
  | "posts"
  | "calendar"
  | "reminders"
  | null;

export const ClientMetricsBanner: React.FC<ClientMetricsBannerProps> = ({
  stats,
  campaigns = [],
  reminders: propReminders,
  calendarEvents: propCalendarEvents,
  onNavigateToCampaigns,
  onSelectCampaign,
}) => {
  const [activeModal, setActiveModal] = useState<ActiveMetricModal>(null);
  const [internalReminders, setInternalReminders] = useState<ClientReminderWithLead[]>([]);
  const [internalCalendar, setInternalCalendar] = useState<ClientCalendarEventItem[]>([]);
  const [loadingModalData, setLoadingModalData] = useState(false);

  const reminders = propReminders ?? internalReminders;
  const calendarEvents = propCalendarEvents ?? internalCalendar;

  const handleOpenModal = (modal: ActiveMetricModal) => {
    setActiveModal(modal);

    if (modal === "calendar" && !propCalendarEvents && internalCalendar.length === 0) {
      setLoadingModalData(true);
      clientPortalService
        .getClientCalendarEvents()
        .then((evs) => setInternalCalendar(evs))
        .catch((err) => console.error("Failed to fetch calendar events:", err))
        .finally(() => setLoadingModalData(false));
    } else if (modal === "reminders" && !propReminders && internalReminders.length === 0) {
      setLoadingModalData(true);
      clientPortalService
        .getClientReminders("pending", 20)
        .then((rems) => setInternalReminders(rems))
        .catch((err) => console.error("Failed to fetch reminders:", err))
        .finally(() => setLoadingModalData(false));
    }
  };

  const activeCampaignsCount =
    stats?.active_campaigns ??
    campaigns.filter((c) => c.status === "active").length;
  const totalCampaignsCount = stats?.total_campaigns ?? campaigns.length;
  const totalLeadsCount = stats?.total_leads ?? 0;
  const newLeadsCount = stats?.new_leads ?? 0;
  const reelsCommitment = stats?.monthly_reels_commitment ?? 0;
  const postsCommitment = stats?.monthly_posts_commitment ?? 0;
  const pendingRemindersCount =
    stats?.pending_reminders ??
    reminders.filter((r) => r.status === "pending").length;
  const calendarCount = stats?.calendar_events ?? calendarEvents.length;

  return (
    <>
      {/* Full-width Metrics Banner */}
      <div className="w-full rounded-2xl border border-slate-200 bg-white p-4 sm:p-5 shadow-xs">
        <div className="mb-3 flex items-center gap-2">
          <span className="h-2 w-2 rounded-full bg-emerald-500" />
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-500">
            Your Business Overview
          </h3>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {/* 1. Campaigns */}
          <button
            type="button"
            onClick={() => handleOpenModal("campaigns")}
            className="group flex flex-col justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-left transition hover:border-slate-300 hover:bg-slate-100/80 cursor-pointer"
          >
            <div>
              <span className="text-2xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-slate-700">
                Campaigns
              </span>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-slate-900">
                {activeCampaignsCount}
                <span className="text-xs font-normal text-slate-500 ml-1">
                  / {totalCampaignsCount}
                </span>
              </p>
            </div>
            <p className="mt-2 text-3xs font-medium text-emerald-700">
              {activeCampaignsCount} Active now &rarr;
            </p>
          </button>

          {/* 2. Leads */}
          <button
            type="button"
            onClick={() => handleOpenModal("leads")}
            className="group flex flex-col justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-left transition hover:border-slate-300 hover:bg-slate-100/80 cursor-pointer"
          >
            <div>
              <span className="text-2xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-slate-700">
                Total Leads
              </span>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-slate-900">
                {totalLeadsCount}
              </p>
            </div>
            <p className="mt-2 text-3xs font-medium text-red-600">
              {newLeadsCount} New Enquiries &rarr;
            </p>
          </button>

          {/* 3. Reels */}
          <button
            type="button"
            onClick={() => handleOpenModal("reels")}
            className="group flex flex-col justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-left transition hover:border-slate-300 hover:bg-slate-100/80 cursor-pointer"
          >
            <div>
              <span className="text-2xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-slate-700">
                Reels This Month
              </span>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-slate-900">
                {reelsCommitment}
                <span className="text-xs font-normal text-slate-500 ml-1">
                  /mo
                </span>
              </p>
            </div>
            <p className="mt-2 text-3xs font-medium text-slate-500 group-hover:text-slate-700">
              Monthly Target &rarr;
            </p>
          </button>

          {/* 4. Posts */}
          <button
            type="button"
            onClick={() => handleOpenModal("posts")}
            className="group flex flex-col justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-left transition hover:border-slate-300 hover:bg-slate-100/80 cursor-pointer"
          >
            <div>
              <span className="text-2xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-slate-700">
                Posts This Month
              </span>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-slate-900">
                {postsCommitment}
                <span className="text-xs font-normal text-slate-500 ml-1">
                  /mo
                </span>
              </p>
            </div>
            <p className="mt-2 text-3xs font-medium text-slate-500 group-hover:text-slate-700">
              Monthly Target &rarr;
            </p>
          </button>

          {/* 5. Calendar */}
          <button
            type="button"
            onClick={() => handleOpenModal("calendar")}
            className="group flex flex-col justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-left transition hover:border-slate-300 hover:bg-slate-100/80 cursor-pointer"
          >
            <div>
              <span className="text-2xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-slate-700">
                Upcoming Events
              </span>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-slate-900">
                {calendarCount}
              </p>
            </div>
            <p className="mt-2 text-3xs font-medium text-slate-500 group-hover:text-slate-700">
              Upcoming Events &rarr;
            </p>
          </button>

          {/* 6. Reminders */}
          <button
            type="button"
            onClick={() => handleOpenModal("reminders")}
            className="group flex flex-col justify-between rounded-xl border border-slate-100 bg-slate-50/70 p-3.5 text-left transition hover:border-slate-300 hover:bg-slate-100/80 cursor-pointer"
          >
            <div>
              <span className="text-2xs font-semibold uppercase tracking-wider text-slate-500 group-hover:text-slate-700">
                Follow-ups
              </span>
              <p className="mt-1.5 text-xl font-bold tabular-nums text-slate-900">
                {pendingRemindersCount}
              </p>
            </div>
            <p className="mt-2 text-3xs font-medium text-amber-600">
              Pending Follow-ups &rarr;
            </p>
          </button>
        </div>
      </div>

      {/* Metric Detail Popup */}
      {activeModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-2xl border border-slate-200">
            {/* Header */}
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-base font-bold text-slate-900">
                {activeModal === "campaigns" && "Campaigns"}
                {activeModal === "leads" && "Leads Overview"}
                {activeModal === "reels" && "Reels This Month"}
                {activeModal === "posts" && "Posts This Month"}
                {activeModal === "calendar" && "Upcoming Events"}
                {activeModal === "reminders" && "Follow-ups"}
              </h3>
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 text-lg leading-none cursor-pointer"
                aria-label="Close"
              >
                &times;
              </button>
            </div>

            {/* Modal Body */}
            <div className="mt-4 max-h-96 overflow-y-auto space-y-3">
              {/* CAMPAIGNS POPUP */}
              {activeModal === "campaigns" && (
                <div>
                  <p className="text-xs text-slate-500 mb-3">
                    Active and archived marketing campaigns for your business.
                  </p>
                  {campaigns.length === 0 ? (
                    <p className="text-xs text-slate-400 italic py-4 text-center">
                      No campaigns available yet.
                    </p>
                  ) : (
                    <div className="space-y-2">
                      {campaigns.map((c) => (
                        <div
                          key={c.id}
                          className="flex items-center justify-between rounded-xl border border-slate-200 p-3 hover:bg-slate-50"
                        >
                          <div>
                            <p className="text-xs font-bold text-slate-900">
                              {c.name}
                            </p>
                            <span
                              className={`mt-1 inline-block rounded px-2 py-0.5 text-3xs font-bold uppercase ${
                                c.status === "active"
                                  ? "bg-emerald-100 text-emerald-800"
                                  : "bg-slate-100 text-slate-600"
                              }`}
                            >
                              {c.status}
                            </span>
                          </div>
                          <div className="text-right">
                            <p className="text-xs font-semibold text-slate-700">
                              {c.lead_stats?.total_leads ?? 0} leads
                            </p>
                            {onSelectCampaign && (
                              <button
                                type="button"
                                onClick={() => {
                                  onSelectCampaign(c.id);
                                  setActiveModal(null);
                                  onNavigateToCampaigns?.();
                                }}
                                className="mt-1 text-2xs font-semibold text-blue-600 hover:underline cursor-pointer"
                              >
                                View Leads &rarr;
                              </button>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* LEADS POPUP */}
              {activeModal === "leads" && (
                <div className="space-y-3">
                  <p className="text-xs text-slate-500">
                    Lead status breakdown across all campaigns:
                  </p>
                  <div className="grid grid-cols-2 gap-2 text-xs">
                    <div className="rounded-xl bg-slate-50 p-3 border border-slate-100">
                      <span className="text-2xs text-slate-500">Total Leads</span>
                      <p className="text-lg font-bold text-slate-900">
                        {stats?.total_leads ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl bg-red-50 p-3 border border-red-100">
                      <span className="text-2xs text-red-700 font-medium">
                        New Enquiries
                      </span>
                      <p className="text-lg font-bold text-red-600">
                        {stats?.new_leads ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl bg-amber-50 p-3 border border-amber-100">
                      <span className="text-2xs text-amber-700 font-medium">
                        Pending Follow-up
                      </span>
                      <p className="text-lg font-bold text-amber-700">
                        {stats?.total_pending ?? 0}
                      </p>
                    </div>
                    <div className="rounded-xl bg-blue-50 p-3 border border-blue-100">
                      <span className="text-2xs text-blue-700 font-medium">
                        Followed Up
                      </span>
                      <p className="text-lg font-bold text-blue-700">
                        {stats?.total_followed_up ?? 0}
                      </p>
                    </div>
                    <div className="col-span-2 rounded-xl bg-emerald-50 p-3 border border-emerald-100">
                      <span className="text-2xs text-emerald-700 font-medium">
                        Completed / Converted
                      </span>
                      <p className="text-lg font-bold text-emerald-700">
                        {stats?.total_completed ?? 0}
                      </p>
                    </div>
                  </div>
                </div>
              )}

              {/* REELS POPUP */}
              {activeModal === "reels" && (
                <div className="space-y-3">
                  <div className="rounded-xl bg-slate-50 p-4 border border-slate-200">
                    <span className="text-2xs font-bold uppercase tracking-wider text-slate-500">
                      Monthly Target
                    </span>
                    <p className="mt-1 text-2xl font-bold text-slate-900">
                      {reelsCommitment} Reels / month
                    </p>
                    <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                      Configured for your account. Switch to the <strong>Reels &amp; Posts</strong> tab to view published videos as they go live.
                    </p>
                  </div>
                </div>
              )}

              {/* POSTS POPUP */}
              {activeModal === "posts" && (
                <div className="space-y-3">
                  <div className="rounded-xl bg-slate-50 p-4 border border-slate-200">
                    <span className="text-2xs font-bold uppercase tracking-wider text-slate-500">
                      Monthly Target
                    </span>
                    <p className="mt-1 text-2xl font-bold text-slate-900">
                      {postsCommitment} Posts / month
                    </p>
                    <p className="mt-2 text-xs text-slate-600 leading-relaxed">
                      Configured for your account. Switch to the <strong>Reels &amp; Posts</strong> tab to view published posts as they go live.
                    </p>
                  </div>
                </div>
              )}

              {/* CALENDAR POPUP */}
              {activeModal === "calendar" && (
                <div>
                  <p className="text-xs text-slate-500 mb-3">
                    Upcoming shoots, editing, launches, and scheduled events:
                  </p>
                  {loadingModalData ? (
                    <div className="py-8 text-center text-slate-400">
                      <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-red-500 border-t-transparent" />
                      <p className="mt-2 text-2xs">Loading events...</p>
                    </div>
                  ) : calendarEvents.length === 0 ? (
                    <div className="rounded-xl bg-slate-50 p-6 text-center border border-slate-200">
                      <p className="text-xs font-semibold text-slate-700">
                        No upcoming events scheduled
                      </p>
                      <p className="mt-1 text-2xs text-slate-400">
                        Shoots, launches, and editing milestones will appear here when scheduled.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {calendarEvents.map((ev) => (
                        <div
                          key={ev.id}
                          className="rounded-xl border border-slate-200 p-3 hover:bg-slate-50 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-900">
                              {ev.title}
                            </span>
                            <span className="rounded bg-blue-100 px-2 py-0.5 text-3xs font-semibold text-blue-800 uppercase">
                              {ev.event_type.replace("_", " ")}
                            </span>
                          </div>
                          <p className="mt-1 text-2xs text-slate-500">
                            Date: <strong>{ev.event_date}</strong>
                            {ev.start_time && ` • ${ev.start_time}`}
                            {ev.end_time && ` - ${ev.end_time}`}
                          </p>
                          {ev.description && (
                            <p className="mt-1 text-2xs text-slate-600">
                              {ev.description}
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* REMINDERS POPUP */}
              {activeModal === "reminders" && (
                <div>
                  <p className="text-xs text-slate-500 mb-3">
                    Upcoming lead follow-ups scheduled for this account:
                  </p>
                  {loadingModalData ? (
                    <div className="py-8 text-center text-slate-400">
                      <div className="mx-auto h-6 w-6 animate-spin rounded-full border-2 border-red-500 border-t-transparent" />
                      <p className="mt-2 text-2xs">Loading follow-ups...</p>
                    </div>
                  ) : reminders.length === 0 ? (
                    <div className="rounded-xl bg-slate-50 p-6 text-center border border-slate-200">
                      <p className="text-xs font-semibold text-slate-700">
                        No pending follow-ups
                      </p>
                      <p className="mt-1 text-2xs text-slate-400">
                        Schedule follow-ups on any lead to track callbacks.
                      </p>
                    </div>
                  ) : (
                    <div className="space-y-2">
                      {reminders.map((rem) => (
                        <div
                          key={rem.id}
                          className="rounded-xl border border-slate-200 p-3 hover:bg-slate-50 text-xs"
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-bold text-slate-900">
                              {rem.leads?.full_name || "Lead Reminder"}
                            </span>
                            <span className="rounded bg-amber-100 px-2 py-0.5 text-3xs font-semibold text-amber-800 uppercase">
                              {rem.status}
                            </span>
                          </div>
                          <p className="mt-1 text-2xs text-slate-500">
                            Due:{" "}
                            <strong>
                              {new Date(rem.reminder_at).toLocaleString([], {
                                dateStyle: "medium",
                                timeStyle: "short",
                              })}
                            </strong>
                          </p>
                          {rem.note && (
                            <p className="mt-1 text-2xs text-slate-600 italic">
                              &ldquo;{rem.note}&rdquo;
                            </p>
                          )}
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="mt-5 flex justify-end border-t border-slate-100 pt-3">
              <button
                type="button"
                onClick={() => setActiveModal(null)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};
