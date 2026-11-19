import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import {
  clientService,
  type AdminDashboardStats,
} from "../../clients/services/client.service";
import AdminSyncDashboard from "../../sync/pages/AdminSyncDashboard";

function formatDate(value: string | null | undefined): string {
  if (!value) return "Just now";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "Recently";
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

export default function AdminDashboardPage() {
  const [stats, setStats] = useState<AdminDashboardStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"overview" | "sync">("overview");

  const loadStats = useCallback(async (quiet = false) => {
    if (quiet) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);

    try {
      const data = await clientService.getAdminDashboardStats();
      setStats(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load operational dashboard statistics."
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadStats();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadStats]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            Operations Dashboard
          </h1>
          <p className="mt-1 text-sm text-slate-500">
            Real-time management overview of clients, campaigns, leads, and synchronizations.
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={() => void loadStats(true)}
            disabled={loading || refreshing}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 shadow-sm transition hover:bg-slate-50 disabled:opacity-60"
          >
            <span>{refreshing ? "Refreshing..." : "↻ Refresh"}</span>
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-slate-200">
        <button
          type="button"
          onClick={() => setActiveTab("overview")}
          className={`border-b-2 px-5 py-3 text-sm font-semibold transition ${
            activeTab === "overview"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Operations Overview
        </button>
        <button
          type="button"
          onClick={() => setActiveTab("sync")}
          className={`border-b-2 px-5 py-3 text-sm font-semibold transition ${
            activeTab === "sync"
              ? "border-blue-600 text-blue-600"
              : "border-transparent text-slate-500 hover:text-slate-800"
          }`}
        >
          Campaign Sync Monitor
        </button>
      </div>

      {/* Error state */}
      {error && activeTab === "overview" && (
        <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          <p className="font-semibold">Unable to load dashboard metrics</p>
          <p className="mt-1 text-xs text-red-600">{error}</p>
          <button
            type="button"
            onClick={() => void loadStats()}
            className="mt-3 font-semibold underline"
          >
            Try again
          </button>
        </div>
      )}

      {/* Tab: Sync Monitor */}
      {activeTab === "sync" && (
        <div>
          <AdminSyncDashboard />
        </div>
      )}

      {/* Tab: Operations Overview */}
      {activeTab === "overview" && (
        <div className="space-y-6">
          {/* Top KPI Cards */}
          <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
            {/* Total Clients */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Total Clients
                </span>
                <span className="rounded-lg bg-blue-50 px-2.5 py-1 text-xs font-bold text-blue-600">
                  {stats ? `${stats.active_clients} Active` : "..."}
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-slate-900">
                  {loading ? "..." : (stats?.total_clients ?? 0)}
                </span>
                <span className="text-xs text-slate-400">
                  registered
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>Inactive: {stats?.inactive_clients ?? 0}</span>
                <Link
                  to="/admin/clients"
                  className="font-semibold text-blue-600 hover:underline"
                >
                  Manage Clients →
                </Link>
              </div>
            </div>

            {/* Active Campaigns */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Active Campaigns
                </span>
                <span className="rounded-lg bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-600">
                  Live
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-slate-900">
                  {loading ? "..." : (stats?.active_campaigns ?? 0)}
                </span>
                <span className="text-xs text-slate-400">
                  running campaigns
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>Google Sheets Synced</span>
                <Link
                  to="/admin/campaigns"
                  className="font-semibold text-blue-600 hover:underline"
                >
                  View Campaigns →
                </Link>
              </div>
            </div>

            {/* Total Leads */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Total Leads
                </span>
                <span className="rounded-lg bg-indigo-50 px-2.5 py-1 text-xs font-bold text-indigo-600">
                  All Time
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-slate-900">
                  {loading ? "..." : (stats?.total_leads ?? 0)}
                </span>
                <span className="text-xs text-slate-400">
                  leads ingested
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>Cross-campaign database</span>
                <Link
                  to="/admin/leads"
                  className="font-semibold text-blue-600 hover:underline"
                >
                  Lead Center →
                </Link>
              </div>
            </div>

            {/* Upcoming Follow-ups */}
            <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm">
              <div className="flex items-center justify-between">
                <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Upcoming Follow-ups
                </span>
                <span className="rounded-lg bg-amber-50 px-2.5 py-1 text-xs font-bold text-amber-600">
                  Pending
                </span>
              </div>
              <div className="mt-3 flex items-baseline gap-2">
                <span className="text-3xl font-extrabold text-slate-900">
                  {loading ? "..." : (stats?.upcoming_follow_ups?.length ?? 0)}
                </span>
                <span className="text-xs text-slate-400">
                  scheduled
                </span>
              </div>
              <div className="mt-3 flex items-center justify-between border-t border-slate-100 pt-3 text-xs text-slate-500">
                <span>Prioritized callbacks</span>
                <span className="text-xs font-medium text-slate-400">Next 7 days</span>
              </div>
            </div>
          </div>

          {/* Activities and Follow-ups Split */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
            {/* Recent Lead Activities */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Recent Lead Activities
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Latest status changes, client calls, and notes
                  </p>
                </div>
                <span className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-semibold text-slate-600">
                  Live Log
                </span>
              </div>

              <div className="mt-4 divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                {loading ? (
                  <div className="py-12 text-center text-sm text-slate-400">
                    Loading recent activities...
                  </div>
                ) : !stats?.recent_activities || stats.recent_activities.length === 0 ? (
                  <div className="py-12 text-center text-sm text-slate-400">
                    No lead activities logged yet.
                  </div>
                ) : (
                  stats.recent_activities.map((activity) => (
                    <div key={activity.id} className="py-3 flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-slate-800">
                            {activity.lead_name}
                          </span>
                          <span className="rounded-md bg-blue-50 px-2 py-0.5 text-2xs font-semibold text-blue-700 uppercase tracking-wide">
                            {activity.activity_type.replaceAll("_", " ")}
                          </span>
                        </div>
                        <p className="mt-1 text-xs text-slate-600 line-clamp-2">
                          {activity.description || "Activity logged"}
                        </p>
                      </div>
                      <span className="whitespace-nowrap text-2xs text-slate-400 mt-0.5">
                        {formatDate(activity.created_at)}
                      </span>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Upcoming Follow-ups */}
            <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
              <div className="flex items-center justify-between border-b border-slate-100 pb-4">
                <div>
                  <h2 className="text-base font-bold text-slate-900">
                    Upcoming Follow-ups
                  </h2>
                  <p className="mt-0.5 text-xs text-slate-500">
                    Scheduled reminders and callback commitments
                  </p>
                </div>
                <span className="rounded-full bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700">
                  Action Required
                </span>
              </div>

              <div className="mt-4 divide-y divide-slate-100 max-h-[380px] overflow-y-auto">
                {loading ? (
                  <div className="py-12 text-center text-sm text-slate-400">
                    Loading upcoming follow-ups...
                  </div>
                ) : !stats?.upcoming_follow_ups || stats.upcoming_follow_ups.length === 0 ? (
                  <div className="py-12 text-center text-sm text-slate-400">
                    No pending follow-ups scheduled.
                  </div>
                ) : (
                  stats.upcoming_follow_ups.map((reminder) => (
                    <div key={reminder.id} className="py-3 flex items-start justify-between gap-3">
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-semibold text-sm text-slate-800">
                            {reminder.lead_name}
                          </span>
                          {reminder.lead_phone && (
                            <span className="text-xs text-slate-400">
                              ({reminder.lead_phone})
                            </span>
                          )}
                        </div>
                        <p className="mt-1 text-xs text-slate-600">
                          {reminder.note || "Scheduled reminder"}
                        </p>
                      </div>
                      <div className="text-right">
                        <span className="inline-block rounded-md bg-amber-50 px-2 py-0.5 text-xs font-semibold text-amber-700">
                          {formatDate(reminder.reminder_at)}
                        </span>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
