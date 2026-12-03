import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ClientCampaign,
  ClientDashboardData,
  ClientLead,
  UpdateLeadInput,
} from "../types/clientPortal.types.ts";
import { clientPortalService } from "../services/clientPortal.service.ts";
import { authService } from "../../auth/auth.service.ts";
import { RefreshCoordinator } from "../utils/clientDashboard.utils.ts";
import { ClientPortalHeader } from "../components/ClientPortalHeader.tsx";
import { ClientPortalSidebar, type ClientPortalNavTab } from "../components/ClientPortalSidebar.tsx";
import { ClientBentoDashboard } from "../components/ClientBentoDashboard.tsx";
import { useSmoothScroll } from "../hooks/useSmoothScroll.ts";
import { PageHeader } from "../components/ui/PageHeader.tsx";
import { ActivityTimelineTab } from "../components/ActivityTimelineTab.tsx";
import { LeadActivityModal } from "../components/LeadActivityModal.tsx";
import { LeadReminderModal } from "../components/LeadReminderModal.tsx";

export default function ClientDashboardPage() {
  useSmoothScroll();

  const [dashboardData, setDashboardData] = useState<ClientDashboardData | null>(null);
  const [campaigns, setCampaigns] = useState<ClientCampaign[]>([]);
  const [loadingInitial, setLoadingInitial] = useState(true);
  const [initialError, setInitialError] = useState<string | null>(null);
  const [remindersRefreshKey, setRemindersRefreshKey] = useState(0);
  const [userEmail, setUserEmail] = useState<string | undefined>();

  // Main Tabs state (Dashboard or Activity, defaulting to Dashboard)
  const [activeMainTab, setActiveMainTab] = useState<ClientPortalNavTab>("dashboard");
  const [isMobileMenuOpen, setIsMobileMenuOpen] = useState(false);
  const [comingSoonFeature, setComingSoonFeature] = useState<string | null>(null);

  // Modals state
  const [selectedLeadForActivity, setSelectedLeadForActivity] = useState<ClientLead | null>(null);
  const [selectedLeadForReminder, setSelectedLeadForReminder] = useState<ClientLead | null>(null);

  // Production coordinator for refresh
  const refreshCoordinatorRef = useRef(new RefreshCoordinator());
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

  // Refresh dashboard after a lead or reminder update
  const handleLeadUpdated = useCallback(async () => {
    setRemindersRefreshKey((prev) => prev + 1);
    await loadInitialData(false);
  }, [loadInitialData]);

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
                  remindersRefreshKey={remindersRefreshKey}
                  onOpenActivity={setSelectedLeadForActivity}
                  onOpenReminder={setSelectedLeadForReminder}
                  onUpdateLead={handleUpdateLead}
                />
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
              Your Dashboard and Activity workflows remain fully operational.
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
