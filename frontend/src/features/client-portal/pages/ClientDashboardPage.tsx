import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ClientCampaign,
  ClientDashboardData,
  ClientLead,
  UpdateLeadInput,
} from "../types/clientPortal.types.ts";
import { clientPortalService } from "../services/clientPortal.service.ts";
import { authService } from "../../auth/auth.service.ts";
import {
  RefreshCoordinator,
  RequestSequencer,
  resolveCampaignEmptyState,
  resolveInitialCampaignId,
} from "../utils/clientDashboard.utils.ts";
import { ClientPortalHeader } from "../components/ClientPortalHeader.tsx";
import { ClientPortalSidebar, type ClientPortalNavTab } from "../components/ClientPortalSidebar.tsx";
import { ClientBentoDashboard } from "../components/ClientBentoDashboard.tsx";
import { useSmoothScroll } from "../hooks/useSmoothScroll.ts";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { CampaignTabBar } from "../components/CampaignTabBar.tsx";
import { CampaignLeadTable } from "../components/CampaignLeadTable.tsx";
import { ReelsPostsTab } from "../components/ReelsPostsTab.tsx";
import { ActivityTimelineTab } from "../components/ActivityTimelineTab.tsx";
import { CalendarTab } from "../components/CalendarTab.tsx";
import { LeadActivityModal } from "../components/LeadActivityModal.tsx";
import { LeadReminderModal } from "../components/LeadReminderModal.tsx";
import { ArchivedCampaignsView } from "../components/ArchivedCampaignsView.tsx";

type MainTab = "dashboard" | "campaigns" | "reels_posts" | "activity" | "calendar";

export default function ClientDashboardPage() {
  useSmoothScroll();

  const [dashboardData, setDashboardData] = useState<ClientDashboardData | null>(null);
  const [campaigns, setCampaigns] = useState<ClientCampaign[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [userEmail, setUserEmail] = useState<string | undefined>();

  // Five Main Tabs state (defaulting to Dashboard)
  const [activeMainTab, setActiveMainTab] = useState<MainTab>("dashboard");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [comingSoonFeature, setComingSoonFeature] = useState<string | null>(null);

  // Campaign selection state
  const [selectedCampaignId, setSelectedCampaignId] = useState<string | null>(null);
  const [isArchiveView, setIsArchiveView] = useState(false);

  // Leads list state
  const [leads, setLeads] = useState<ClientLead[]>([]);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [workflowFilter, setWorkflowFilter] = useState("all");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalLeads, setTotalLeads] = useState(0);

  // Modals state
  const [selectedLeadForActivity, setSelectedLeadForActivity] = useState<ClientLead | null>(null);
  const [selectedLeadForReminder, setSelectedLeadForReminder] = useState<ClientLead | null>(null);

  // Production coordinators for refresh & request sequencing
  const refreshCoordinatorRef = useRef(new RefreshCoordinator());
  const sequencerRef = useRef(new RequestSequencer());
  const dashboardDataRef = useRef<ClientDashboardData | null>(null);

  useEffect(() => {
    dashboardDataRef.current = dashboardData;
  }, [dashboardData]);

  // Load session user email for the profile section
  useEffect(() => {
    void authService.getSession().then((session) => {
      setUserEmail(session?.user?.email);
    });
  }, []);

  // Search input debouncing
  useEffect(() => {
    const handler = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 250);

    return () => clearTimeout(handler);
  }, [search]);

  // Core execution function for fetching dashboard and campaign summary
  const executeInitialDataFetch = useCallback(async (isUserRetry = false) => {
    if (!dashboardDataRef.current || isUserRetry) {
      setLoadingInitial(true);
      setInitialError(null);
    }

    try {
      const [dash, camps] = await Promise.all([
        clientPortalService.getDashboard(),
        clientPortalService.getCampaigns(),
      ]);
      setDashboardData(dash);
      setCampaigns(camps);
      setInitialError(null);

      // Select first active campaign if none selected yet
      if (camps.length > 0) {
        setSelectedCampaignId((prev) => resolveInitialCampaignId(camps, prev));
      }
    } catch (err: unknown) {
      console.error("Failed to load client portal initial data:", err);
      if (!dashboardDataRef.current || isUserRetry) {
        const msg =
          err instanceof Error
            ? err.message
            : "Failed to load dashboard data. Please try again.";
        setInitialError(msg);
      }
    } finally {
      setLoadingInitial(false);
    }
  }, []);

  // Coordinated initial load & refresh handler
  const loadInitialData = useCallback(
    async (isUserRetry = false) => {
      await refreshCoordinatorRef.current.run(() =>
        executeInitialDataFetch(isUserRetry)
      );
    },
    [executeInitialDataFetch]
  );

  useEffect(() => {
    let isMounted = true;
    const timer = setTimeout(() => {
      if (isMounted) {
        void loadInitialData();
      }
    }, 0);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [loadInitialData]);

  // Fetch leads whenever selectedCampaignId, debouncedSearch, workflowFilter, or page changes
  const loadLeads = useCallback(async () => {
    if (!selectedCampaignId) {
      setLeads([]);
      setTotalLeads(0);
      setTotalPages(1);
      setLoadingLeads(false);
      setLeadsError(null);
      return;
    }

    const { requestId, signal } = sequencerRef.current.startRequest();
    setLoadingLeads(true);
    setLeadsError(null);

    try {
      const data = await clientPortalService.getCampaignLeads(
        selectedCampaignId,
        {
          search: debouncedSearch,
          workflow_status: workflowFilter,
          page,
          page_size: 25,
        },
        { signal }
      );

      if (!sequencerRef.current.isLatest(requestId)) {
        return;
      }

      setLeads(data.leads || []);
      setPage(data.pagination.page);
      setTotalPages(data.pagination.total_pages);
      setTotalLeads(data.pagination.total);
      setLeadsError(null);
    } catch (err: unknown) {
      if (sequencerRef.current.isAbortedOrSuperseded(err, requestId)) {
        return;
      }

      console.error("Failed to load campaign leads:", err);
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to load campaign leads. Please try again.";
      setLeadsError(msg);
    } finally {
      if (sequencerRef.current.isLatest(requestId)) {
        setLoadingLeads(false);
      }
    }
  }, [selectedCampaignId, debouncedSearch, workflowFilter, page]);

  useEffect(() => {
    let isMounted = true;
    const sequencer = sequencerRef.current;
    const timer = setTimeout(() => {
      if (isMounted) {
        void loadLeads();
      }
    }, 0);

    return () => {
      isMounted = false;
      clearTimeout(timer);
      sequencer.abortCurrent();
    };
  }, [loadLeads]);

  const handleSelectCampaign = (id: string) => {
    if (id === selectedCampaignId) return;
    setSelectedCampaignId(id);
    setPage(1);
    setLeads([]);
    setTotalLeads(0);
    setTotalPages(1);
    setLeadsError(null);
  };

  const handleToggleArchiveView = (showArchive: boolean) => {
    setIsArchiveView(showArchive);
    setPage(1);
    setSearch("");
    setDebouncedSearch("");
    setWorkflowFilter("all");
    setLeads([]);
    setTotalLeads(0);
    setTotalPages(1);
    setLeadsError(null);

    if (showArchive && completedCampaigns.length > 0) {
      setSelectedCampaignId(completedCampaigns[0].id);
    } else if (!showArchive && activeCampaigns.length > 0) {
      setSelectedCampaignId(activeCampaigns[0].id);
    } else {
      setSelectedCampaignId(null);
    }
  };

  // Refresh everything after a lead or reminder update
  const handleLeadUpdated = useCallback(async () => {
    await Promise.all([
      loadInitialData(false),
      loadLeads(),
    ]);
  }, [loadInitialData, loadLeads]);

  // Update lead inline and coordinate reload
  const handleUpdateLead = useCallback(
    async (leadId: string, updates: UpdateLeadInput) => {
      await clientPortalService.updateLead(leadId, updates);
      await handleLeadUpdated();
    },
    [handleLeadUpdated]
  );

  const handleSignOut = async () => {
    try {
      await authService.logout();
    } catch (err) {
      console.error("Sign out error:", err);
    } finally {
      window.location.href = "/client/login";
    }
  };

  const handleSidebarTabSelect = (tab: ClientPortalNavTab) => {
    setActiveMainTab(tab);
    setIsMobileMenuOpen(false);
  };

  const activeCampaigns = campaigns.filter((c) => c.status === "active");
  const completedCampaigns = campaigns.filter((c) => c.status === "completed");

  const currentSelectedCampaign =
    campaigns.find((c) => c.id === selectedCampaignId) || null;

  const campaignEmptyState = resolveCampaignEmptyState(
    campaigns.length,
    activeCampaigns.length,
    isArchiveView
  );

  const clientDisplayName =
    dashboardData?.business_name ||
    dashboardData?.client_name ||
    "Client Portal";

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col font-sans">
      {/* 1. Header (Client logo on LEFT, IntelEra AI logo on RIGHT) */}
      <ClientPortalHeader
        businessName={clientDisplayName}
        clientName={dashboardData?.client_name}
        logoUrl={dashboardData?.logo_url}
        userEmail={userEmail}
        onToggleMobileMenu={() => setIsMobileMenuOpen((prev) => !prev)}
        onSignOut={() => void handleSignOut()}
      />

      {/* Main Body with Sidebar Navigation */}
      <div className="flex flex-1 w-full">
        {/* 2. Sidebar with profile & logout at bottom */}
        <ClientPortalSidebar
          activeTab={activeMainTab}
          onSelectTab={handleSidebarTabSelect}
          onSelectComingSoon={(feat) => {
            setComingSoonFeature(feat);
            setIsMobileMenuOpen(false);
          }}
          isOpenMobile={isMobileMenuOpen}
          onCloseMobile={() => setIsMobileMenuOpen(false)}
          activeCampaignsCount={activeCampaigns.length}
          clientName={dashboardData?.client_name}
          businessName={dashboardData?.business_name}
        />

        {/* 3. Main Content Container */}
        <div className="flex-1 flex flex-col min-w-0">
          {loadingInitial && !dashboardData ? (
            <div className="flex flex-col items-center justify-center py-24 text-slate-400">
              <div className="h-8 w-8 animate-spin rounded-full border-3 border-slate-900 border-t-transparent" />
              <span className="mt-3 text-xs font-medium text-slate-600">
                Loading client dashboard...
              </span>
            </div>
          ) : initialError && !dashboardData ? (
            <div className="mx-auto my-12 max-w-lg rounded-2xl border border-red-200 bg-white p-8 text-center shadow-xs">
              <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-red-100 text-red-600">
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
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  />
                </svg>
              </div>
              <h2 className="mt-4 text-base font-bold text-slate-900">
                {initialError.toLowerCase().includes("deactivated")
                  ? "Account Deactivated"
                  : "Failed to load dashboard"}
              </h2>
              <p className="mt-2 text-xs text-slate-600">{initialError}</p>
              {initialError.toLowerCase().includes("deactivated") ? (
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => void handleSignOut()}
                    className="inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer"
                  >
                    Sign Out
                  </button>
                </div>
              ) : (
                <button
                  type="button"
                  onClick={() => void loadInitialData(true)}
                  className="mt-5 inline-flex items-center gap-2 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer"
                >
                  Retry
                </button>
              )}
            </div>
          ) : (
            <main className="w-full flex-1 px-4 py-6 sm:px-6 lg:px-8">
              {activeMainTab === "dashboard" && (
                <ClientBentoDashboard
                  clientName={dashboardData?.client_name}
                  businessName={dashboardData?.business_name}
                  joiningDate={dashboardData?.joining_date}
                  stats={dashboardData?.stats}
                  campaigns={campaigns}
                  onNavigateTab={handleSidebarTabSelect}
                  onOpenActivity={setSelectedLeadForActivity}
                  onOpenReminder={setSelectedLeadForReminder}
                  onUpdateLead={handleUpdateLead}
                />
              )}

              {activeMainTab === "campaigns" && (
                <div className="space-y-6">
                  <PageHeader
                    title="Campaigns & Leads"
                    subtitle="Track active marketing campaigns, review incoming lead enquiries, and record follow-ups."
                  />

                  {/* Campaign Tabs Bar with Attention Badges */}
                  {campaigns.length > 0 && (
                    <CampaignTabBar
                      activeCampaigns={activeCampaigns}
                      completedCount={completedCampaigns.length}
                      selectedCampaignId={selectedCampaignId}
                      onSelectCampaign={handleSelectCampaign}
                      isArchiveView={isArchiveView}
                      onToggleArchiveView={handleToggleArchiveView}
                    />
                  )}

                    {campaignEmptyState === "no_campaigns" ? (
                      <div className="my-10 rounded-2xl border border-slate-200 bg-white p-12 text-center shadow-xs">
                        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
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
                              d="M19 11H5m14 0a2 2 0 012 2v6a2 2 0 01-2 2H5a2 2 0 01-2-2v-6a2 2 0 012-2m14 0V9a2 2 0 00-2-2M5 11V9a2 2 0 012-2m0 0V5a2 2 0 012-2h6a2 2 0 012 2v2M7 7h10"
                            />
                          </svg>
                        </div>
                        <h3 className="mt-4 text-sm font-bold text-slate-900">
                          No campaigns available yet
                        </h3>
                        <p className="mt-1 text-xs text-slate-500 max-w-sm mx-auto">
                          There are currently no active or archived marketing campaigns set up for your account. Please contact your account manager for assistance.
                        </p>
                      </div>
                    ) : isArchiveView ? (
                      <ArchivedCampaignsView
                        completedCampaigns={completedCampaigns}
                        selectedCampaign={currentSelectedCampaign}
                        onSelectCampaign={(c) => {
                          handleSelectCampaign(c.id);
                        }}
                        leads={leads}
                        loadingLeads={loadingLeads}
                        leadsError={leadsError}
                        onRetryLeads={() => void loadLeads()}
                        search={search}
                        onSearchChange={setSearch}
                        workflowFilter={workflowFilter}
                        onWorkflowFilterChange={(val) => {
                          setWorkflowFilter(val);
                          setPage(1);
                        }}
                        page={page}
                        totalPages={totalPages}
                        totalLeads={totalLeads}
                        onPageChange={setPage}
                        onOpenActivity={setSelectedLeadForActivity}
                        onOpenReminder={setSelectedLeadForReminder}
                        onReturnToActive={() => handleToggleArchiveView(false)}
                      />
                    ) : campaignEmptyState ===
                      "no_active_campaigns_archived_exist" ? (
                      <div className="my-8 rounded-2xl border border-slate-200 bg-white p-8 text-center shadow-xs">
                        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-500">
                          <svg
                            className="h-5 w-5"
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                          >
                            <path
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                              d="M5 8h14M5 8a2 2 0 110-4h14a2 2 0 110 4M5 8v10a2 2 0 002 2h10a2 2 0 002-2V8m-9 4h4"
                            />
                          </svg>
                        </div>
                        <h3 className="mt-3 text-sm font-semibold text-slate-900">
                          No active campaigns running
                        </h3>
                        <p className="mt-1 text-xs text-slate-500">
                          You have {completedCampaigns.length} completed campaign
                          {completedCampaigns.length === 1 ? "" : "s"} in the
                          historical archive.
                        </p>
                        <button
                          type="button"
                          onClick={() => handleToggleArchiveView(true)}
                          className="mt-4 inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer"
                        >
                          View Archived Campaigns &rarr;
                        </button>
                      </div>
                    ) : (
                      <div className="space-y-4">
                        {/* Active Campaign Title / Meta Bar */}
                        <div className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
                          <div>
                            <h2 className="text-lg font-bold text-slate-900">
                              {currentSelectedCampaign?.name || "Campaign Leads"}
                            </h2>
                            <p className="text-xs text-slate-500">
                              Manage incoming responses, record call logs, and track follow-ups.
                            </p>
                          </div>

                          {currentSelectedCampaign?.last_synced_at && (
                            <div className="flex items-center gap-1.5 text-2xs text-slate-400">
                              <span className="h-1.5 w-1.5 rounded-full bg-emerald-500" />
                              <span>
                                Last synchronized:{" "}
                                {new Date(
                                  currentSelectedCampaign.last_synced_at
                                ).toLocaleTimeString([], {
                                  hour: "2-digit",
                                  minute: "2-digit",
                                })}
                              </span>
                            </div>
                          )}
                        </div>

                        {/* Minimal 8-Column Campaign Leads Table */}
                        <CampaignLeadTable
                          leads={leads}
                          loading={loadingLeads}
                          error={leadsError}
                          onRetry={() => void loadLeads()}
                          search={search}
                          onSearchChange={setSearch}
                          workflowFilter={workflowFilter}
                          onWorkflowFilterChange={(val) => {
                            setWorkflowFilter(val);
                            setPage(1);
                          }}
                          page={page}
                          totalPages={totalPages}
                          totalLeads={totalLeads}
                          onPageChange={setPage}
                          onOpenActivity={setSelectedLeadForActivity}
                          onOpenReminder={setSelectedLeadForReminder}
                          onUpdateLead={handleUpdateLead}
                        />
                      </div>
                    )}
                  </div>
                )}

                {activeMainTab === "reels_posts" && (
                  <div>
                    <PageHeader
                      title="Reels & Posts"
                      subtitle="Track monthly video and graphic production commitments and live published Instagram content."
                    />
                    <ReelsPostsTab
                      reelsCommitment={dashboardData?.stats?.monthly_reels_commitment}
                      postsCommitment={dashboardData?.stats?.monthly_posts_commitment}
                      reelsPublished={dashboardData?.stats?.reels_published_this_month}
                      postsPublished={dashboardData?.stats?.posts_published_this_month}
                    />
                  </div>
                )}

                {activeMainTab === "calendar" && (
                  <div>
                    <PageHeader
                      title="Upcoming Events"
                      subtitle="Monthly production shoots, content delivery deadlines, and campaign launches."
                    />
                    <CalendarTab />
                  </div>
                )}

                {activeMainTab === "activity" && (
                  <div>
                    <PageHeader
                      title="Activity History"
                      subtitle="Real-time audit log of team actions, status updates, and campaign synchronizations."
                    />
                    <ActivityTimelineTab />
                  </div>
                )}
              </main>
          )}
        </div>
      </div>

      {/* Modals */}
      {selectedLeadForActivity && (
        <LeadActivityModal
          lead={selectedLeadForActivity}
          isOpen={Boolean(selectedLeadForActivity)}
          onClose={() => setSelectedLeadForActivity(null)}
          onLeadUpdated={handleLeadUpdated}
          onOpenReminder={(lead) => {
            setSelectedLeadForActivity(null);
            setSelectedLeadForReminder(lead);
          }}
        />
      )}

      {selectedLeadForReminder && (
        <LeadReminderModal
          lead={selectedLeadForReminder}
          isOpen={Boolean(selectedLeadForReminder)}
          onClose={() => setSelectedLeadForReminder(null)}
          onReminderUpdated={handleLeadUpdated}
        />
      )}

      {/* Informational Coming Soon Modal */}
      {comingSoonFeature && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-2xl bg-white p-6 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <span className="rounded-md bg-amber-100 px-2 py-0.5 text-2xs font-bold uppercase tracking-wider text-amber-800">
                  Coming Soon
                </span>
                <h3 className="text-base font-bold text-slate-900">
                  {comingSoonFeature}
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setComingSoonFeature(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
                aria-label="Close"
              >
                &times;
              </button>
            </div>

            <p className="mt-4 text-xs text-slate-600 leading-relaxed">
              The <strong>{comingSoonFeature}</strong> module is scheduled for rollout in upcoming releases.
            </p>
            <p className="mt-2 text-2xs text-slate-400">
              Your Campaigns, Reels & Posts, and Activity workflows remain fully operational.
            </p>

            <div className="mt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setComingSoonFeature(null)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer"
              >
                Understood
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
