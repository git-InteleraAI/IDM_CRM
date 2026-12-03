import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import gsap from "gsap";
import { useIstGreeting } from "../hooks/useIstGreeting.ts";
import {
  formatCommitmentProgress,
  formatOnboardingDate,
  getTodayDateStringIST,
  isValidCallDoneDate,
  RequestSequencer,
  resolvePendingRemindersCount,
} from "../utils/clientDashboard.utils.ts";
import { clientPortalService } from "../services/clientPortal.service.ts";
import { ClientCalendarModal } from "./ClientCalendarModal.tsx";
import { LeadStatusBadge } from "./ui/StatusBadge.tsx";
import type {
  ClientCalendarEventItem,
  ClientCampaign,
  ClientDashboardStats,
  ClientLead,
  ClientReminderWithLead,
  ContentItem,
  ContentItemStatus,
  UpdateLeadInput,
} from "../types/clientPortal.types.ts";
import { RESPONSE_LABEL_MAP } from "../types/clientPortal.types.ts";
import {
  formatISODate,
} from "../../calendar/utils/calendar.utils.ts";

export type DashboardTabType =
  | "reels"
  | "posts"
  | "campaigns"
  | "leads"
  | "reminders";

interface ClientBentoDashboardProps {
  clientName?: string;
  businessName?: string;
  joiningDate?: string | null;
  stats?: ClientDashboardStats;
  campaigns: ClientCampaign[];
  remindersRefreshKey?: number;
  onOpenActivity?: (lead: ClientLead) => void;
  onOpenReminder?: (lead: ClientLead) => void;
  onUpdateLead?: (leadId: string, input: UpdateLeadInput) => Promise<void>;
}

function formatDate(isoStr: string | null | undefined): string {
  if (!isoStr) return "—";
  try {
    const d = new Date(isoStr);
    if (Number.isNaN(d.getTime())) return isoStr;
    return d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return isoStr;
  }
}

const CONTENT_STATUS_MAP: Record<
  ContentItemStatus,
  { label: string; badgeClass: string }
> = {
  editing: {
    label: "Editing",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  review: {
    label: "In Review",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  approved: {
    label: "Approved",
    badgeClass: "bg-blue-100 text-blue-800 border-blue-200",
  },
  published: {
    label: "Published",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

export const ClientBentoDashboard: React.FC<ClientBentoDashboardProps> = ({
  clientName,
  businessName,
  joiningDate,
  stats,
  campaigns,
  remindersRefreshKey = 0,
  onOpenActivity,
  onOpenReminder,
}) => {
  const displayName = businessName || clientName || "Valued Client";
  const { greeting } = useIstGreeting(displayName);

  // Animation container
  const containerRef = useRef<HTMLDivElement>(null);

  // Five Interactive Dashboard Tabs (default: reels)
  const [activeDashboardTab, setActiveDashboardTab] =
    useState<DashboardTabType>("reels");

  // Calendar Modal state
  const [isCalendarModalOpen, setIsCalendarModalOpen] = useState(false);

  // Data states
  const [calendarEvents, setCalendarEvents] = useState<
    ClientCalendarEventItem[]
  >([]);
  const [contentItems, setContentItems] = useState<ContentItem[]>([]);
  const [remindersList, setRemindersList] = useState<ClientReminderWithLead[]>(
    []
  );
  const [hasLoadedReminders, setHasLoadedReminders] = useState(false);
  const [loadingReminders, setLoadingReminders] = useState(false);
  const [remindersError, setRemindersError] = useState<string | null>(null);
  const remindersSequencerRef = useRef(new RequestSequencer());
  const [loadingData, setLoadingData] = useState(true);

  // Filters for Content Tabs
  const [contentStatusFilter, setContentStatusFilter] = useState<string>("all");

  // State for Tab 4 (Leads per Campaign - Two-step interaction)
  const [selectedCampaignForLeads, setSelectedCampaignForLeads] =
    useState<ClientCampaign | null>(null);
  const [campaignLeads, setCampaignLeads] = useState<ClientLead[]>([]);
  const [loadingCampaignLeads, setLoadingCampaignLeads] = useState(false);
  const [campaignLeadsError, setCampaignLeadsError] = useState<string | null>(
    null
  );
  const [leadsSearch, setLeadsSearch] = useState("");
  const [leadsStatusFilter, setLeadsStatusFilter] = useState("all");
  const [leadsPage, setLeadsPage] = useState(1);
  const [leadsTotalPages, setLeadsTotalPages] = useState(1);
  const [leadsTotalCount, setLeadsTotalCount] = useState(0);

  const [updatingCallDateLeadId, setUpdatingCallDateLeadId] = useState<string | null>(null);
  const [callDateError, setCallDateError] = useState<{ leadId: string; message: string } | null>(null);

  const todayIST = getTodayDateStringIST();

  const handleCallDateChange = async (leadId: string, newDate: string) => {
    if (newDate && !isValidCallDoneDate(newDate)) {
      setCallDateError({
        leadId,
        message: "Call Done Date cannot be earlier than today.",
      });
      return;
    }

    setCallDateError(null);
    setUpdatingCallDateLeadId(leadId);

    try {
      const updates: UpdateLeadInput = {
        call_done_date: newDate ? newDate : null,
      };

      await clientPortalService.updateLead(leadId, updates);

      setCampaignLeads((prevLeads) =>
        prevLeads.map((lead) =>
          lead.id === leadId
            ? { ...lead, call_done_date: newDate ? newDate : null }
            : lead
        )
      );
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to update Call Done Date. Please try again.";
      setCallDateError({ leadId, message: msg });
    } finally {
      setUpdatingCallDateLeadId(null);
    }
  };

  // Reminders status filter
  const [reminderStatusFilter, setReminderStatusFilter] = useState<
    "all" | "pending" | "completed"
  >("pending");

  // Initial data loading
  useEffect(() => {
    let isMounted = true;

    async function loadDashboardData() {
      try {
        const [calRes, contentRes, remRes] = await Promise.allSettled([
          clientPortalService.getClientCalendarEvents(),
          clientPortalService.getClientContentItems(),
          clientPortalService.getClientReminders("pending", 50),
        ]);

        if (!isMounted) return;

        if (calRes.status === "fulfilled") {
          setCalendarEvents(calRes.value || []);
        }
        if (contentRes.status === "fulfilled") {
          setContentItems(contentRes.value || []);
        }
        if (remRes.status === "fulfilled") {
          setRemindersList(remRes.value || []);
          setHasLoadedReminders(true);
          setRemindersError(null);
        } else {
          const msg =
            remRes.reason instanceof Error
              ? remRes.reason.message
              : "Failed to load reminders.";
          setRemindersError(msg);
        }
      } catch (err) {
        console.warn("Failed to load dashboard supplementary data:", err);
      } finally {
        if (isMounted) setLoadingData(false);
      }
    }

    void loadDashboardData();

    return () => {
      isMounted = false;
    };
  }, []);

  // Refresh follow-up reminders independently after activity/reminder saves
  useEffect(() => {
    if (remindersRefreshKey <= 0) return;

    let isMounted = true;
    const { requestId } = remindersSequencerRef.current.startRequest();

    async function refreshReminders() {
      setLoadingReminders(true);
      setRemindersError(null);
      try {
        const refreshed = await clientPortalService.getClientReminders("pending", 50);
        if (!isMounted || !remindersSequencerRef.current.isLatest(requestId)) {
          return;
        }
        setRemindersList(refreshed || []);
        setHasLoadedReminders(true);
        setRemindersError(null);
      } catch (err) {
        if (!isMounted || !remindersSequencerRef.current.isLatest(requestId)) {
          return;
        }
        const msg =
          err instanceof Error
            ? err.message
            : "Failed to refresh reminders. Please try again.";
        setRemindersError(msg);
      } finally {
        if (isMounted && remindersSequencerRef.current.isLatest(requestId)) {
          setLoadingReminders(false);
        }
      }
    }

    const timer = setTimeout(() => {
      if (isMounted) {
        void refreshReminders();
      }
    }, 0);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [remindersRefreshKey]);

  // GSAP animation
  useEffect(() => {
    if (!containerRef.current) return;
    if (
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches
    ) {
      return;
    }

    const ctx = gsap.context(() => {
      gsap.fromTo(
        ".bento-anim-card",
        { opacity: 0, y: 12 },
        {
          opacity: 1,
          y: 0,
          duration: 0.4,
          stagger: 0.05,
          ease: "power2.out",
          clearProps: "all",
        }
      );
    }, containerRef);

    return () => ctx.revert();
  }, []);

  // Next Upcoming Shoot Date Calculation
  const nextShootEvent = useMemo(() => {
    const todayStr = formatISODate(new Date());
    const shootEvents = calendarEvents
      .filter((ev) => ev.event_type && ev.event_type.toLowerCase() === "shoot")
      .filter((ev) => ev.event_date >= todayStr)
      .sort((a, b) => a.event_date.localeCompare(b.event_date));
    return shootEvents[0] || null;
  }, [calendarEvents]);

  // Derived counts for the 5 tabs
  const reelsList = useMemo(
    () => contentItems.filter((i) => i.content_type === "reel"),
    [contentItems]
  );
  const postsList = useMemo(
    () => contentItems.filter((i) => i.content_type === "post"),
    [contentItems]
  );

  // Actual published counts (using stats or filtering loaded content items)
  const publishedReelsCount = useMemo(() => {
    if (typeof stats?.reels_published_this_month === "number") {
      return stats.reels_published_this_month;
    }
    return reelsList.filter((r) => r.status === "published").length;
  }, [stats, reelsList]);

  const publishedPostsCount = useMemo(() => {
    if (typeof stats?.posts_published_this_month === "number") {
      return stats.posts_published_this_month;
    }
    return postsList.filter((p) => p.status === "published").length;
  }, [stats, postsList]);

  // Formatted commitment progress (Actual / Commitment with safe zero handling)
  const reelsProgress = useMemo(
    () => formatCommitmentProgress(publishedReelsCount, stats?.monthly_reels_commitment),
    [publishedReelsCount, stats]
  );

  const postsProgress = useMemo(
    () => formatCommitmentProgress(publishedPostsCount, stats?.monthly_posts_commitment),
    [publishedPostsCount, stats]
  );

  const campaignsCount = campaigns.length;
  const totalLeadsCount =
    stats?.total_leads ||
    campaigns.reduce((acc, c) => acc + (c.lead_stats?.total_leads || 0), 0);
  const pendingRemindersCount = resolvePendingRemindersCount(
    remindersList,
    hasLoadedReminders,
    stats?.pending_reminders
  );

  // Load leads for selected campaign in Tab 4
  const fetchCampaignLeads = useCallback(
    async (
      campaignId: string,
      searchVal: string,
      statusVal: string,
      pageVal: number
    ) => {
      setLoadingCampaignLeads(true);
      setCampaignLeadsError(null);
      try {
        const filterParams =
          statusVal === "converted"
            ? { response: "converted" as const }
            : { workflow_status: statusVal };

        const res = await clientPortalService.getCampaignLeads(campaignId, {
          search: searchVal,
          ...filterParams,
          page: pageVal,
          page_size: 15,
        });
        setCampaignLeads(res.leads || []);
        setLeadsTotalPages(res.pagination?.total_pages || 1);
        setLeadsTotalCount(res.pagination?.total || 0);
      } catch (err) {
        setCampaignLeadsError(
          err instanceof Error ? err.message : "Failed to load campaign leads."
        );
      } finally {
        setLoadingCampaignLeads(false);
      }
    },
    []
  );

  const handleSelectCampaignForLeads = (camp: ClientCampaign) => {
    setSelectedCampaignForLeads(camp);
    setLeadsPage(1);
    void fetchCampaignLeads(camp.id, leadsSearch, leadsStatusFilter, 1);
  };

  const handleSearchLeads = (searchVal: string) => {
    setLeadsSearch(searchVal);
    setLeadsPage(1);
    if (selectedCampaignForLeads) {
      void fetchCampaignLeads(
        selectedCampaignForLeads.id,
        searchVal,
        leadsStatusFilter,
        1
      );
    }
  };

  const handleStatusFilterLeads = (statusVal: string) => {
    setLeadsStatusFilter(statusVal);
    setLeadsPage(1);
    if (selectedCampaignForLeads) {
      void fetchCampaignLeads(
        selectedCampaignForLeads.id,
        leadsSearch,
        statusVal,
        1
      );
    }
  };

  const handlePageChangeLeads = (pageVal: number) => {
    setLeadsPage(pageVal);
    if (selectedCampaignForLeads) {
      void fetchCampaignLeads(
        selectedCampaignForLeads.id,
        leadsSearch,
        leadsStatusFilter,
        pageVal
      );
    }
  };

  // Toggle Reminder Status
  const handleToggleReminderStatus = async (reminderId: string) => {
    try {
      await clientPortalService.updateReminderStatus(reminderId, "completed");
      setRemindersList((prev) =>
        prev.map((r) =>
          r.id === reminderId ? { ...r, status: "completed" } : r
        )
      );
    } catch (err) {
      console.error("Failed to update reminder status:", err);
    }
  };

  // Filtered Reels
  const filteredReels = useMemo(() => {
    if (contentStatusFilter === "all") return reelsList;
    return reelsList.filter((r) => r.status === contentStatusFilter);
  }, [reelsList, contentStatusFilter]);

  // Filtered Posts
  const filteredPosts = useMemo(() => {
    if (contentStatusFilter === "all") return postsList;
    return postsList.filter((p) => p.status === contentStatusFilter);
  }, [postsList, contentStatusFilter]);

  // Filtered Reminders
  const filteredReminders = useMemo(() => {
    if (reminderStatusFilter === "all") return remindersList;
    return remindersList.filter((r) => r.status === reminderStatusFilter);
  }, [remindersList, reminderStatusFilter]);

  return (
    <div ref={containerRef} className="space-y-6">
      {/* ========================================================================= */}
      {/* SECTION 3: GREETING SECTION — THREE SEPARATE LINES & CALENDAR ICON        */}
      {/* ========================================================================= */}
      <div className="bento-anim-card relative overflow-hidden rounded-2xl border border-slate-200/80 bg-white p-6 shadow-xs sm:p-7">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1">
            {/* Dynamic Greeting */}
            <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">
              {greeting}
            </h1>

            {/* Three Separate Information Lines */}
            <div className="space-y-1 pt-2">
              {/* Line 1: Business name */}
              <p className="text-sm font-bold text-slate-900 sm:text-base">
                {displayName}
              </p>

              {/* Line 2: Onboarding date */}
              <p className="text-xs font-medium text-slate-600 sm:text-sm">
                {formatOnboardingDate(joiningDate)}
              </p>

              {/* Line 3: Shoot Date */}
              <p className="text-xs font-medium text-slate-600 sm:text-sm">
                {nextShootEvent
                  ? `Shoot Date: ${formatOnboardingDate(
                      nextShootEvent.event_date
                    )}`
                  : "No upcoming shoot scheduled"}
              </p>
            </div>
          </div>

          {/* Section 4: Compact Calendar Button */}
          <div className="flex items-center gap-2 self-start">
            <button
              type="button"
              onClick={() => setIsCalendarModalOpen(true)}
              className="flex min-h-11 min-w-13 shrink-0 flex-col items-center justify-center gap-0.5 rounded-xl border border-red-400 bg-white px-2.5 py-1.5 text-center text-slate-700 shadow-2xs transition hover:border-red-500 hover:bg-red-50/40 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400 focus-visible:ring-offset-2 active:scale-95 cursor-pointer sm:min-h-12 sm:min-w-14 sm:px-3"
              aria-label="Open Calendar"
              title="Open Calendar Quick-View"
            >
              <svg
                className="h-4.5 w-4.5 shrink-0 sm:h-5 sm:w-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
                aria-hidden="true"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
              <span className="text-[10px] font-semibold leading-none tracking-tight sm:text-[11px]">
                Calendar
              </span>
            </button>
          </div>
        </div>
      </div>

      {/* ========================================================================= */}
      {/* SECTION 5: EXACTLY FIVE INTERACTIVE DASHBOARD TABS                        */}
      {/* ========================================================================= */}
      <div className="bento-anim-card grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {/* TAB 1: Reels */}
        <button
          type="button"
          onClick={() => {
            setActiveDashboardTab("reels");
            setContentStatusFilter("all");
          }}
          className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 cursor-pointer ${
            activeDashboardTab === "reels"
              ? "border-slate-900 bg-slate-900 text-white shadow-md ring-2 ring-slate-900/10"
              : "border-slate-200/80 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 shadow-2xs"
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-2xs font-bold uppercase tracking-wider ${
                activeDashboardTab === "reels"
                  ? "text-slate-300"
                  : "text-slate-500"
              }`}
            >
              Reels
            </span>
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                activeDashboardTab === "reels"
                  ? "bg-white/10 text-white"
                  : "bg-slate-100 text-slate-600 group-hover:bg-slate-200"
              }`}
            >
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
          </div>
          <div className="my-2">
            <div className="flex items-baseline gap-1.5">
              <span
                className={`text-2xl font-black tracking-tight tabular-nums sm:text-3xl ${
                  activeDashboardTab === "reels" ? "text-white" : "text-slate-900"
                }`}
              >
                {reelsProgress.actual}
              </span>
              <span
                className={`text-xs font-bold tabular-nums ${
                  activeDashboardTab === "reels" ? "text-slate-300" : "text-slate-400"
                }`}
              >
                / {reelsProgress.commitmentDisplay}
              </span>
            </div>
            {/* Progress indicator */}
            <div
              className={`mt-2 h-1.5 w-full overflow-hidden rounded-full ${
                activeDashboardTab === "reels" ? "bg-white/20" : "bg-slate-100"
              }`}
            >
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  activeDashboardTab === "reels" ? "bg-rose-400" : "bg-rose-500"
                }`}
                style={{ width: `${reelsProgress.progressPercent}%` }}
              />
            </div>
          </div>
          <div
            className={`flex items-center justify-between border-t pt-2 text-3xs font-semibold ${
              activeDashboardTab === "reels"
                ? "border-white/10 text-slate-300"
                : "border-slate-100 text-slate-500"
            }`}
          >
            <span>{reelsProgress.actual} published · {reelsProgress.progressPercent}%</span>
            <span
              className={`font-bold transition-transform ${
                activeDashboardTab === "reels"
                  ? "text-white group-hover:translate-x-0.5"
                  : "text-slate-900 group-hover:translate-x-0.5"
              }`}
            >
              &rarr;
            </span>
          </div>
          {activeDashboardTab === "reels" && (
            <div className="absolute bottom-0 inset-x-4 h-1 rounded-t-full bg-rose-500" />
          )}
        </button>

        {/* TAB 2: Posts */}
        <button
          type="button"
          onClick={() => {
            setActiveDashboardTab("posts");
            setContentStatusFilter("all");
          }}
          className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 cursor-pointer ${
            activeDashboardTab === "posts"
              ? "border-slate-900 bg-slate-900 text-white shadow-md ring-2 ring-slate-900/10"
              : "border-slate-200/80 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 shadow-2xs"
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-2xs font-bold uppercase tracking-wider ${
                activeDashboardTab === "posts"
                  ? "text-slate-300"
                  : "text-slate-500"
              }`}
            >
              Posts
            </span>
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                activeDashboardTab === "posts"
                  ? "bg-white/10 text-white"
                  : "bg-slate-100 text-slate-600 group-hover:bg-slate-200"
              }`}
            >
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
          </div>
          <div className="my-2">
            <div className="flex items-baseline gap-1.5">
              <span
                className={`text-2xl font-black tracking-tight tabular-nums sm:text-3xl ${
                  activeDashboardTab === "posts" ? "text-white" : "text-slate-900"
                }`}
              >
                {postsProgress.actual}
              </span>
              <span
                className={`text-xs font-bold tabular-nums ${
                  activeDashboardTab === "posts" ? "text-slate-300" : "text-slate-400"
                }`}
              >
                / {postsProgress.commitmentDisplay}
              </span>
            </div>
            {/* Progress indicator */}
            <div
              className={`mt-2 h-1.5 w-full overflow-hidden rounded-full ${
                activeDashboardTab === "posts" ? "bg-white/20" : "bg-slate-100"
              }`}
            >
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  activeDashboardTab === "posts" ? "bg-rose-400" : "bg-rose-500"
                }`}
                style={{ width: `${postsProgress.progressPercent}%` }}
              />
            </div>
          </div>
          <div
            className={`flex items-center justify-between border-t pt-2 text-3xs font-semibold ${
              activeDashboardTab === "posts"
                ? "border-white/10 text-slate-300"
                : "border-slate-100 text-slate-500"
            }`}
          >
            <span>{postsProgress.actual} published · {postsProgress.progressPercent}%</span>
            <span
              className={`font-bold transition-transform ${
                activeDashboardTab === "posts"
                  ? "text-white group-hover:translate-x-0.5"
                  : "text-slate-900 group-hover:translate-x-0.5"
              }`}
            >
              &rarr;
            </span>
          </div>
          {activeDashboardTab === "posts" && (
            <div className="absolute bottom-0 inset-x-4 h-1 rounded-t-full bg-rose-500" />
          )}
        </button>

        {/* TAB 3: Campaigns */}
        <button
          type="button"
          onClick={() => setActiveDashboardTab("campaigns")}
          className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 cursor-pointer ${
            activeDashboardTab === "campaigns"
              ? "border-slate-900 bg-slate-900 text-white shadow-md ring-2 ring-slate-900/10"
              : "border-slate-200/80 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 shadow-2xs"
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-2xs font-bold uppercase tracking-wider ${
                activeDashboardTab === "campaigns"
                  ? "text-slate-300"
                  : "text-slate-500"
              }`}
            >
              Campaigns
            </span>
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                activeDashboardTab === "campaigns"
                  ? "bg-white/10 text-white"
                  : "bg-slate-100 text-slate-600 group-hover:bg-slate-200"
              }`}
            >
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
                  d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"
                />
              </svg>
            </div>
          </div>
          <div className="my-2">
            <span
              className={`text-2xl font-black tracking-tight tabular-nums sm:text-3xl ${
                activeDashboardTab === "campaigns"
                  ? "text-white"
                  : "text-slate-900"
              }`}
            >
              {campaignsCount}
            </span>
          </div>
          <div
            className={`flex items-center justify-between border-t pt-2 text-3xs font-semibold ${
              activeDashboardTab === "campaigns"
                ? "border-white/10 text-slate-300"
                : "border-slate-100 text-slate-500"
            }`}
          >
            <span>Marketing pipelines</span>
            <span
              className={`font-bold transition-transform ${
                activeDashboardTab === "campaigns"
                  ? "text-white group-hover:translate-x-0.5"
                  : "text-slate-900 group-hover:translate-x-0.5"
              }`}
            >
              &rarr;
            </span>
          </div>
          {activeDashboardTab === "campaigns" && (
            <div className="absolute bottom-0 inset-x-4 h-1 rounded-t-full bg-rose-500" />
          )}
        </button>

        {/* TAB 4: Leads per Campaign */}
        <button
          type="button"
          onClick={() => {
            setActiveDashboardTab("leads");
            setSelectedCampaignForLeads(null);
          }}
          className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 cursor-pointer ${
            activeDashboardTab === "leads"
              ? "border-slate-900 bg-slate-900 text-white shadow-md ring-2 ring-slate-900/10"
              : "border-slate-200/80 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 shadow-2xs"
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-2xs font-bold uppercase tracking-wider ${
                activeDashboardTab === "leads"
                  ? "text-slate-300"
                  : "text-slate-500"
              }`}
            >
              Leads
            </span>
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                activeDashboardTab === "leads"
                  ? "bg-white/10 text-white"
                  : "bg-slate-100 text-slate-600 group-hover:bg-slate-200"
              }`}
            >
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
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                />
              </svg>
            </div>
          </div>
          <div className="my-2">
            <span
              className={`text-2xl font-black tracking-tight tabular-nums sm:text-3xl ${
                activeDashboardTab === "leads" ? "text-white" : "text-slate-900"
              }`}
            >
              {totalLeadsCount}
            </span>
          </div>
          <div
            className={`flex items-center justify-between border-t pt-2 text-3xs font-semibold ${
              activeDashboardTab === "leads"
                ? "border-white/10 text-slate-300"
                : "border-slate-100 text-slate-500"
            }`}
          >
            <span>Customer enquiries</span>
            <span
              className={`font-bold transition-transform ${
                activeDashboardTab === "leads"
                  ? "text-white group-hover:translate-x-0.5"
                  : "text-slate-900 group-hover:translate-x-0.5"
              }`}
            >
              &rarr;
            </span>
          </div>
          {activeDashboardTab === "leads" && (
            <div className="absolute bottom-0 inset-x-4 h-1 rounded-t-full bg-rose-500" />
          )}
        </button>

        {/* TAB 5: Follow-ups / Reminders */}
        <button
          type="button"
          onClick={() => setActiveDashboardTab("reminders")}
          className={`group relative flex flex-col justify-between rounded-2xl border p-4 text-left transition-all duration-200 cursor-pointer ${
            activeDashboardTab === "reminders"
              ? "border-slate-900 bg-slate-900 text-white shadow-md ring-2 ring-slate-900/10"
              : "border-slate-200/80 bg-white text-slate-700 hover:border-slate-300 hover:bg-slate-50 shadow-2xs"
          }`}
        >
          <div className="flex items-center justify-between">
            <span
              className={`text-2xs font-bold uppercase tracking-wider ${
                activeDashboardTab === "reminders"
                  ? "text-slate-300"
                  : "text-slate-500"
              }`}
            >
              Follow-ups
            </span>
            <div
              className={`flex h-7 w-7 items-center justify-center rounded-lg transition ${
                activeDashboardTab === "reminders"
                  ? "bg-white/10 text-white"
                  : "bg-slate-100 text-slate-600 group-hover:bg-slate-200"
              }`}
            >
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
          </div>
          <div className="my-2">
            <span
              className={`text-2xl font-black tracking-tight tabular-nums sm:text-3xl ${
                activeDashboardTab === "reminders"
                  ? "text-white"
                  : "text-slate-900"
              }`}
            >
              {pendingRemindersCount}
            </span>
          </div>
          <div
            className={`flex items-center justify-between border-t pt-2 text-3xs font-semibold ${
              activeDashboardTab === "reminders"
                ? "border-white/10 text-slate-300"
                : "border-slate-100 text-slate-500"
            }`}
          >
            <span>Pending callbacks</span>
            <span
              className={`font-bold transition-transform ${
                activeDashboardTab === "reminders"
                  ? "text-white group-hover:translate-x-0.5"
                  : "text-slate-900 group-hover:translate-x-0.5"
              }`}
            >
              &rarr;
            </span>
          </div>
          {activeDashboardTab === "reminders" && (
            <div className="absolute bottom-0 inset-x-4 h-1 rounded-t-full bg-rose-500" />
          )}
        </button>
      </div>

      {/* ========================================================================= */}
      {/* SECTION 6: SELECTED TAB CONTENT AREA                                      */}
      {/* ========================================================================= */}
      <div className="bento-anim-card rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs sm:p-6 min-h-[420px]">
        {/* ===================================================================== */}
        {/* TAB 1 CONTENT: REELS                                                  */}
        {/* ===================================================================== */}
        {activeDashboardTab === "reels" && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                    Instagram Reels
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Video production workflow, editing statuses, and live published links ({reelsProgress.actual} of {reelsProgress.commitmentDisplay} published)
                </p>
              </div>

              {/* Status Filter Pills */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    "all",
                    "editing",
                    "review",
                    "approved",
                    "published",
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setContentStatusFilter(st)}
                    className={`rounded-lg px-2.5 py-1 text-2xs font-semibold capitalize transition cursor-pointer ${
                      contentStatusFilter === st
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {st === "all" ? "All Reels" : st}
                  </button>
                ))}
              </div>
            </div>

            {loadingData ? (
              <div className="py-16 text-center text-xs text-slate-400 animate-pulse">
                Loading Instagram Reels...
              </div>
            ) : filteredReels.length === 0 ? (
              <div className="py-16 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400 mb-3">
                  <svg
                    className="h-6 w-6"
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
                <p className="text-sm font-semibold text-slate-900">
                  No Reels found
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  No reel records match the selected production filter.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredReels.map((reel) => {
                  const statusInfo =
                    CONTENT_STATUS_MAP[reel.status] ||
                    CONTENT_STATUS_MAP.editing;

                  return (
                    <div
                      key={reel.id}
                      className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50/50 rounded-xl px-2 transition-colors"
                    >
                      <div className="space-y-1 min-w-0 pr-4">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-purple-100 text-purple-700 text-xs font-bold">
                            ▶
                          </span>
                          <h3 className="text-sm font-bold text-slate-900 truncate">
                            {reel.title}
                          </h3>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-2xs text-slate-500 pl-8">
                          {reel.scheduled_date && (
                            <span>
                              📅 Scheduled: {formatDate(reel.scheduled_date)}
                            </span>
                          )}
                          {reel.description && (
                            <>
                              <span>•</span>
                              <span className="truncate max-w-md">
                                {reel.description}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 self-start sm:self-auto pl-8 sm:pl-0">
                        {/* Status badge */}
                        <span
                          className={`rounded-md border px-2.5 py-1 text-2xs font-bold uppercase tracking-wider ${statusInfo.badgeClass}`}
                        >
                          {statusInfo.label}
                        </span>

                        {/* Instagram Link */}
                        {reel.published_url ? (
                          <a
                            href={reel.published_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 bg-pink-50 px-2.5 py-1 text-2xs font-semibold text-pink-700 transition hover:bg-pink-100"
                          >
                            <span>Instagram</span>
                            <svg
                              className="h-3 w-3"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                              />
                            </svg>
                          </a>
                        ) : (
                          <span className="text-3xs text-slate-400 italic">
                            Unpublished
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 2 CONTENT: POSTS                                                  */}
        {/* ===================================================================== */}
        {activeDashboardTab === "posts" && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <div className="flex items-center gap-2">
                  <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                    Instagram Feed Posts
                  </h2>
                </div>
                <p className="text-xs text-slate-500 mt-0.5">
                  Graphic carousels and static feed content scheduled for publication ({postsProgress.actual} of {postsProgress.commitmentDisplay} published)
                </p>
              </div>

              {/* Status Filter Pills */}
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    "all",
                    "editing",
                    "review",
                    "approved",
                    "published",
                  ] as const
                ).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setContentStatusFilter(st)}
                    className={`rounded-lg px-2.5 py-1 text-2xs font-semibold capitalize transition cursor-pointer ${
                      contentStatusFilter === st
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {st === "all" ? "All Posts" : st}
                  </button>
                ))}
              </div>
            </div>

            {loadingData ? (
              <div className="py-16 text-center text-xs text-slate-400 animate-pulse">
                Loading Feed Posts...
              </div>
            ) : filteredPosts.length === 0 ? (
              <div className="py-16 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400 mb-3">
                  <svg
                    className="h-6 w-6"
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
                <p className="text-sm font-semibold text-slate-900">
                  No Posts found
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  No feed post records match the selected production filter.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredPosts.map((post) => {
                  const statusInfo =
                    CONTENT_STATUS_MAP[post.status] ||
                    CONTENT_STATUS_MAP.editing;

                  return (
                    <div
                      key={post.id}
                      className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50/50 rounded-xl px-2 transition-colors"
                    >
                      <div className="space-y-1 min-w-0 pr-4">
                        <div className="flex items-center gap-2">
                          <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-md bg-sky-100 text-sky-700 text-xs font-bold">
                            🖼
                          </span>
                          <h3 className="text-sm font-bold text-slate-900 truncate">
                            {post.title}
                          </h3>
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-2xs text-slate-500 pl-8">
                          {post.scheduled_date && (
                            <span>
                              📅 Scheduled: {formatDate(post.scheduled_date)}
                            </span>
                          )}
                          {post.description && (
                            <>
                              <span>•</span>
                              <span className="truncate max-w-md">
                                {post.description}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-3 shrink-0 self-start sm:self-auto pl-8 sm:pl-0">
                        {/* Status badge */}
                        <span
                          className={`rounded-md border px-2.5 py-1 text-2xs font-bold uppercase tracking-wider ${statusInfo.badgeClass}`}
                        >
                          {statusInfo.label}
                        </span>

                        {/* Instagram Link */}
                        {post.published_url ? (
                          <a
                            href={post.published_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg border border-pink-200 bg-pink-50 px-2.5 py-1 text-2xs font-semibold text-pink-700 transition hover:bg-pink-100"
                          >
                            <span>Instagram</span>
                            <svg
                              className="h-3 w-3"
                              fill="none"
                              viewBox="0 0 24 24"
                              stroke="currentColor"
                            >
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                              />
                            </svg>
                          </a>
                        ) : (
                          <span className="text-3xs text-slate-400 italic">
                            Unpublished
                          </span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 3 CONTENT: CAMPAIGNS                                              */}
        {/* ===================================================================== */}
        {activeDashboardTab === "campaigns" && (
          <div className="space-y-4">
            <div className="border-b border-slate-100 pb-4">
              <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                Campaigns
              </h2>
              <p className="text-xs text-slate-500">
                Synchronized marketing campaigns and lead collection metrics
              </p>
            </div>

            {campaigns.length === 0 ? (
              <div className="py-16 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400 mb-3">
                  <svg
                    className="h-6 w-6"
                    fill="none"
                    viewBox="0 0 24 24"
                    stroke="currentColor"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M11 5.882V19.24a1.76 1.76 0 01-3.417.592l-2.147-6.15M18 13a3 3 0 100-6M5.436 13.683A4.001 4.001 0 017 6h1.832c4.1 0 7.625-1.234 9.168-3v14c-1.543-1.766-5.067-3-9.168-3H7a3.988 3.988 0 01-1.564-.317z"
                    />
                  </svg>
                </div>
                <p className="text-sm font-semibold text-slate-900">
                  No campaigns configured
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  Please contact your account manager to activate campaigns.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
                {campaigns.map((camp) => (
                  <div
                    key={camp.id}
                    className="flex flex-col justify-between rounded-xl border border-slate-200/80 bg-slate-50/50 p-4 transition hover:border-slate-300 hover:bg-slate-50"
                  >
                    <div>
                      <div className="flex items-center justify-between gap-2">
                        <h3 className="text-sm font-bold text-slate-900 truncate">
                          {camp.name}
                        </h3>
                        <span
                          className={`rounded-md px-2 py-0.5 text-3xs font-extrabold uppercase shrink-0 ${
                            camp.status === "active"
                              ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                              : "bg-slate-200 text-slate-700"
                          }`}
                        >
                          {camp.status}
                        </span>
                      </div>

                      <div className="mt-3 space-y-1 text-2xs text-slate-500">
                        <p>Created: {formatDate(camp.created_at)}</p>
                        {camp.last_synced_at && (
                          <p className="flex items-center gap-1 text-slate-400">
                            <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                            Synced: {formatDate(camp.last_synced_at)}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between border-t border-slate-200/70 pt-3">
                      <span className="rounded-md bg-white px-2 py-0.5 text-2xs font-bold text-slate-800 border border-slate-200 tabular-nums">
                        {camp.lead_stats?.total_leads || 0} leads
                      </span>

                      <button
                        type="button"
                        onClick={() => {
                          handleSelectCampaignForLeads(camp);
                          setActiveDashboardTab("leads");
                        }}
                        className="inline-flex items-center gap-1 text-xs font-semibold text-slate-900 hover:text-rose-600 transition cursor-pointer"
                      >
                        <span>View Leads</span>
                        <span>&rarr;</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}

            <div className="pt-2 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setActiveDashboardTab("leads")}
                className="text-xs font-semibold text-slate-500 hover:text-slate-800 transition cursor-pointer"
              >
                View Campaign Leads &rarr;
              </button>
            </div>
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 4 CONTENT: LEADS PER CAMPAIGN (TWO-STEP INTERACTION)               */}
        {/* ===================================================================== */}
        {activeDashboardTab === "leads" && (
          <div className="space-y-4">
            {/* STEP 1: CAMPAIGN SELECTION VIEW */}
            {!selectedCampaignForLeads ? (
              <div className="space-y-4">
                <div className="border-b border-slate-100 pb-4">
                  <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                    Leads per Campaign
                  </h2>
                  <p className="text-xs text-slate-500">
                    Select a campaign to inspect its incoming customer enquiries
                  </p>
                </div>

                {campaigns.length === 0 ? (
                  <div className="py-16 text-center text-xs text-slate-400">
                    No campaigns available.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-100">
                    {campaigns.map((camp) => (
                      <div
                        key={camp.id}
                        onClick={() => handleSelectCampaignForLeads(camp)}
                        className="flex flex-col gap-3 py-4 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50/70 rounded-xl px-3 transition-colors cursor-pointer group"
                      >
                        <div className="space-y-1 min-w-0 pr-4">
                          <div className="flex items-center gap-2">
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-700 text-xs font-bold group-hover:bg-slate-900 group-hover:text-white transition">
                              🎯
                            </span>
                            <h3 className="text-sm font-bold text-slate-900 truncate">
                              {camp.name}
                            </h3>
                          </div>
                          <p className="text-2xs text-slate-500 pl-9">
                            Created: {formatDate(camp.created_at)}
                            {camp.last_synced_at &&
                              ` • Synced: ${formatDate(camp.last_synced_at)}`}
                          </p>
                        </div>

                        <div className="flex items-center gap-4 self-start sm:self-auto pl-9 sm:pl-0">
                          <div className="text-right">
                            <span className="inline-flex rounded-md bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-900 tabular-nums">
                              {camp.lead_stats?.total_leads || 0} Leads
                            </span>
                            {camp.lead_stats?.new_leads ? (
                              <p className="text-3xs text-emerald-600 font-bold mt-0.5">
                                {camp.lead_stats.new_leads} new enquiries
                              </p>
                            ) : null}
                          </div>

                          <span className="rounded-lg bg-slate-900 px-3 py-1.5 text-xs font-semibold text-white shadow-2xs group-hover:bg-slate-800 transition">
                            Open Leads &rarr;
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              /* STEP 2: INDIVIDUAL CAMPAIGN LEADS VIEW */
              <div className="space-y-4">
                {/* Back Button & Campaign Header */}
                <div className="border-b border-slate-100 pb-4">
                  <button
                    type="button"
                    onClick={() => setSelectedCampaignForLeads(null)}
                    className="mb-2 inline-flex items-center gap-1.5 text-xs font-bold text-slate-700 hover:text-slate-900 transition cursor-pointer"
                  >
                    <span>&larr; Back to Campaigns</span>
                  </button>

                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                        {selectedCampaignForLeads.name}
                      </h2>
                      <p className="text-xs text-slate-500">
                        Displaying customer enquiry records exclusively for this
                        campaign
                      </p>
                    </div>

                    <span className="rounded-md bg-slate-100 px-2.5 py-1 text-xs font-bold text-slate-800 tabular-nums self-start sm:self-auto">
                      {leadsTotalCount} Leads
                    </span>
                  </div>
                </div>

                {/* Search & Filter Controls */}
                <div className="flex flex-wrap gap-2.5">
                  <input
                    type="text"
                    value={leadsSearch}
                    onChange={(e) => handleSearchLeads(e.target.value)}
                    placeholder="Search by name, phone or area..."
                    className="h-9 min-w-[220px] flex-1 rounded-xl border border-slate-200 bg-white px-3 text-xs text-slate-900 placeholder:text-slate-400 outline-none focus:border-slate-900"
                  />

                  <select
                    value={leadsStatusFilter}
                    onChange={(e) => handleStatusFilterLeads(e.target.value)}
                    className="h-9 rounded-xl border border-slate-200 bg-white px-3 text-xs font-medium text-slate-700 outline-none focus:border-slate-900"
                  >
                    <option value="all">All Workflow Statuses</option>
                    <option value="pending">Pending</option>
                    <option value="followed_up">Followed Up</option>
                    <option value="completed">Completed</option>
                    <option value="converted">Converted</option>
                  </select>
                </div>

                {/* Leads Table */}
                {loadingCampaignLeads ? (
                  <div className="py-16 text-center text-xs text-slate-400 animate-pulse">
                    Loading campaign leads...
                  </div>
                ) : campaignLeadsError ? (
                  <div className="rounded-xl border border-rose-200 bg-rose-50 p-4 text-center text-xs text-rose-700">
                    {campaignLeadsError}
                  </div>
                ) : campaignLeads.length === 0 ? (
                  <div className="py-16 text-center text-xs text-slate-400">
                    No leads found for this campaign and filter.
                  </div>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200/80">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50/80 text-3xs font-extrabold uppercase tracking-wider text-slate-400 border-b border-slate-200/80">
                        <tr>
                          <th className="px-3.5 py-2.5">Lead Details</th>
                          <th className="px-3.5 py-2.5">Area</th>
                          <th className="px-3.5 py-2.5">Date</th>
                          <th className="px-3.5 py-2.5">Call Done Date</th>
                          <th className="px-3.5 py-2.5">Response</th>
                          <th className="px-3.5 py-2.5">Comments</th>
                          <th className="px-3.5 py-2.5 text-right">Actions</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 bg-white">
                        {campaignLeads.map((lead) => {
                          const responseLabel = lead.response
                            ? RESPONSE_LABEL_MAP[lead.response] || lead.response
                            : "Not Contacted";

                          return (
                            <tr
                              key={lead.id}
                              className="hover:bg-slate-50/60 transition-colors"
                            >
                              <td className="px-3.5 py-3">
                                <p className="font-bold text-slate-900">
                                  {lead.full_name || "Unknown"}
                                </p>
                                <p className="text-3xs text-slate-500 font-mono">
                                  {lead.phone_number || "—"}
                                </p>
                              </td>

                              <td className="px-3.5 py-3 text-slate-600">
                                {lead.area || "—"}
                              </td>

                              <td className="px-3.5 py-3 text-slate-500 text-3xs">
                                {formatDate(lead.created_time || lead.created_at)}
                              </td>

                              {/* Call Done Date (Editable) */}
                              <td className="px-3.5 py-3 whitespace-nowrap">
                                <div className="flex flex-col gap-0.5">
                                  <div className="inline-flex items-center gap-1">
                                    <input
                                      type="date"
                                      min={todayIST}
                                      value={lead.call_done_date || ""}
                                      disabled={updatingCallDateLeadId === lead.id}
                                      onChange={(e) => handleCallDateChange(lead.id, e.target.value)}
                                      className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-2xs text-slate-800 shadow-2xs outline-none focus:border-red-500 focus:ring-1 focus:ring-red-100 disabled:opacity-50 cursor-pointer"
                                    />
                                    {lead.call_done_date && (
                                      <button
                                        type="button"
                                        disabled={updatingCallDateLeadId === lead.id}
                                        onClick={() => handleCallDateChange(lead.id, "")}
                                        title="Clear call date"
                                        className="rounded p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer disabled:opacity-40"
                                      >
                                        &times;
                                      </button>
                                    )}
                                    {updatingCallDateLeadId === lead.id && (
                                      <span className="text-3xs text-slate-400 animate-pulse font-medium">
                                        Saving...
                                      </span>
                                    )}
                                  </div>
                                  {callDateError?.leadId === lead.id && (
                                    <span className="text-3xs text-rose-600 font-medium max-w-[140px] truncate">
                                      {callDateError.message}
                                    </span>
                                  )}
                                </div>
                              </td>

                              <td className="px-3.5 py-3">
                                <LeadStatusBadge
                                  kind="response"
                                  value={lead.response}
                                  label={responseLabel}
                                />
                              </td>

                              <td className="px-3.5 py-3 text-slate-500 max-w-[160px] truncate">
                                {lead.comments || "—"}
                              </td>

                              <td className="px-3.5 py-3 text-right">
                                <div className="inline-flex items-center gap-1.5">
                                  {onOpenActivity && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenActivity(lead)}
                                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-3xs font-semibold text-slate-700 hover:bg-slate-50"
                                      title="View / Log Activity"
                                    >
                                      Activity
                                    </button>
                                  )}
                                  {onOpenReminder && (
                                    <button
                                      type="button"
                                      onClick={() => onOpenReminder(lead)}
                                      className="rounded-md border border-slate-200 bg-white px-2 py-1 text-3xs font-semibold text-slate-700 hover:bg-slate-50"
                                      title="Set Follow-up Reminder"
                                    >
                                      Reminder
                                    </button>
                                  )}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}

                {/* Pagination */}
                {leadsTotalPages > 1 && (
                  <div className="flex items-center justify-between pt-2">
                    <span className="text-2xs text-slate-500">
                      Page {leadsPage} of {leadsTotalPages}
                    </span>

                    <div className="flex gap-1.5">
                      <button
                        type="button"
                        disabled={leadsPage <= 1}
                        onClick={() => handlePageChangeLeads(Math.max(1, leadsPage - 1))}
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-2xs font-semibold text-slate-700 disabled:opacity-40"
                      >
                        Previous
                      </button>
                      <button
                        type="button"
                        disabled={leadsPage >= leadsTotalPages}
                        onClick={() =>
                          handlePageChangeLeads(
                            Math.min(leadsTotalPages, leadsPage + 1)
                          )
                        }
                        className="rounded-lg border border-slate-200 bg-white px-2.5 py-1 text-2xs font-semibold text-slate-700 disabled:opacity-40"
                      >
                        Next
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ===================================================================== */}
        {/* TAB 5 CONTENT: FOLLOW-UPS / REMINDERS                                */}
        {/* ===================================================================== */}
        {activeDashboardTab === "reminders" && (
          <div className="space-y-4">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 pb-4">
              <div>
                <h2 className="text-base font-bold text-slate-900 sm:text-lg">
                  Follow-ups & Reminders
                </h2>
                <p className="text-xs text-slate-500">
                  Scheduled lead callbacks, deadlines, and customer notifications
                </p>
              </div>

              {/* Status Filter */}
              <div className="flex gap-1.5">
                {(["pending", "completed", "all"] as const).map((st) => (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setReminderStatusFilter(st)}
                    className={`rounded-lg px-2.5 py-1 text-2xs font-semibold capitalize transition cursor-pointer ${
                      reminderStatusFilter === st
                        ? "bg-slate-900 text-white shadow-2xs"
                        : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                    }`}
                  >
                    {st}
                  </button>
                ))}
              </div>
            </div>

            {remindersError && (
              <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 px-4 py-2.5 text-xs font-medium text-rose-700">
                {remindersError}
              </div>
            )}

            {loadingData || (loadingReminders && !hasLoadedReminders) ? (
              <div className="py-16 text-center text-xs text-slate-400 animate-pulse">
                Loading reminders...
              </div>
            ) : remindersError && !hasLoadedReminders && filteredReminders.length === 0 ? (
              <div className="py-16 text-center text-xs text-rose-600">
                Unable to load follow-up reminders.
              </div>
            ) : filteredReminders.length === 0 ? (
              <div className="py-16 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400 mb-3">
                  <svg
                    className="h-6 w-6"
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
                <p className="text-sm font-semibold text-slate-900">
                  No reminders found
                </p>
                <p className="mt-1 text-xs text-slate-500">
                  All scheduled lead follow-ups are completed.
                </p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {filteredReminders.map((rem) => {
                  const isPending = rem.status === "pending";
                  const isOverdue =
                    isPending && new Date(rem.reminder_at) < new Date();

                  return (
                    <div
                      key={rem.id}
                      className="flex flex-col gap-3 py-3.5 sm:flex-row sm:items-center sm:justify-between hover:bg-slate-50/50 rounded-xl px-2 transition-colors"
                    >
                      <div className="space-y-1 min-w-0 pr-4">
                        <div className="flex items-center gap-2">
                          <h3 className="text-sm font-bold text-slate-900 truncate">
                            {rem.leads?.full_name || "Lead Follow-up"}
                          </h3>

                          {/* Status Badge */}
                          <span
                            className={`rounded-md px-2 py-0.5 text-3xs font-extrabold uppercase ${
                              rem.status === "completed"
                                ? "bg-emerald-100 text-emerald-800 border border-emerald-200"
                                : isOverdue
                                ? "bg-rose-100 text-rose-800 border border-rose-200"
                                : "bg-amber-100 text-amber-800 border border-amber-200"
                            }`}
                          >
                            {rem.status === "completed"
                              ? "Completed"
                              : isOverdue
                              ? "Overdue"
                              : "Upcoming"}
                          </span>
                        </div>

                        <p className="text-2xs text-slate-500">
                          Scheduled: {formatDate(rem.reminder_at)}
                          {rem.leads?.phone_number && (
                            <span> • 📞 {rem.leads.phone_number}</span>
                          )}
                        </p>

                        {rem.note && (
                          <p className="text-2xs text-slate-600 bg-slate-50 p-2 rounded-lg border border-slate-100 mt-1 max-w-xl">
                            {rem.note}
                          </p>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0 self-start sm:self-auto">
                        {isPending && (
                          <button
                            type="button"
                            onClick={() =>
                              void handleToggleReminderStatus(rem.id)
                            }
                            className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-2xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-slate-900 transition cursor-pointer"
                          >
                            <span>✓ Mark Completed</span>
                          </button>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
      </div>

      {/* ========================================================================= */}
      {/* SECTION 4: CALENDAR POPUP MODAL                                           */}
      {/* ========================================================================= */}
      <ClientCalendarModal
        isOpen={isCalendarModalOpen}
        onClose={() => setIsCalendarModalOpen(false)}
        events={calendarEvents}
        loading={loadingData}
      />
    </div>
  );
};
