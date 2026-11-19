import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import {
  clientService,
  type Client,
  type ClientWorkspaceOverview,
} from "../services/client.service";
import { leadService, type Lead } from "../../leads/services/lead.service";
import EditClientModal from "../components/EditClientModal";
import CampaignModal from "../../campaigns/components/CampaignModal";
import { AdminEventModal } from "../../calendar/components/AdminEventModal";
import { ExcelCalendarImportModal } from "../../calendar/components/ExcelCalendarImportModal";
import { calendarService } from "../../calendar/services/calendar.service";
import { AdminContentStudio } from "../../content/components/AdminContentStudio";
import type { ClientCalendarEventItem } from "../../client-portal/types/clientPortal.types";
import {
  getEventTypeBadge,
  formatTimeRange,
} from "../../calendar/utils/calendar.utils";

function formatDate(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

function formatDateOnly(value: string | null | undefined): string {
  if (!value) return "—";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  }).format(date);
}

export default function ClientWorkspacePage() {
  const { id: clientId } = useParams<{ id: string }>();

  const [overview, setOverview] = useState<ClientWorkspaceOverview | null>(null);
  const [leads, setLeads] = useState<Lead[]>([]);
  const [leadsLoading, setLeadsLoading] = useState(false);
  const [leadsTotal, setLeadsTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<
    "overview" | "campaigns" | "leads" | "sheets" | "calendar" | "content"
  >("overview");

  // Modals
  const [editingClient, setEditingClient] = useState<Client | null>(null);
  const [showAddCampaign, setShowAddCampaign] = useState(false);
  const [editingEvent, setEditingEvent] = useState<ClientCalendarEventItem | null>(null);
  const [showAddEvent, setShowAddEvent] = useState(false);
  const [showImportExcel, setShowImportExcel] = useState(false);

  const handleDeleteEvent = async (eventId: string, title: string) => {
    if (!window.confirm(`Are you sure you want to delete event "${title}"?`)) return;
    try {
      await calendarService.deleteCalendarEvent(clientId!, eventId);
      void loadWorkspace();
    } catch (err) {
      window.alert(err instanceof Error ? err.message : "Failed to delete event.");
    }
  };

  const loadWorkspace = useCallback(async () => {
    if (!clientId) return;

    setLoading(true);
    setError(null);

    try {
      const data = await clientService.getClientWorkspaceOverview(clientId);
      setOverview(data);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load client workspace."
      );
    } finally {
      setLoading(false);
    }
  }, [clientId]);

  const loadLeads = useCallback(async () => {
    if (!clientId) return;

    setLeadsLoading(true);
    try {
      const result = await leadService.getLeads({
        client_id: clientId,
        page: 1,
        page_size: 50,
      });
      setLeads(result.items);
      setLeadsTotal(result.total);
    } catch {
      // Non-blocking lead fetch
    } finally {
      setLeadsLoading(false);
    }
  }, [clientId]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadWorkspace();
      void loadLeads();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadWorkspace, loadLeads]);

  const handleClientUpdated = (updated: Client) => {
    if (overview) {
      setOverview({
        ...overview,
        client: updated,
      });
    }
    setEditingClient(null);
  };

  const handleCampaignSaved = () => {
    setShowAddCampaign(false);
    void loadWorkspace();
  };

  if (loading) {
    return (
      <div className="flex h-96 items-center justify-center">
        <div className="text-center">
          <div className="inline-block h-8 w-8 animate-spin rounded-full border-4 border-solid border-[#B5090B] border-r-transparent"></div>
          <p className="mt-3 text-sm font-medium text-[#77716A]">
            Loading Client Workspace...
          </p>
        </div>
      </div>
    );
  }

  if (error || !overview) {
    return (
      <div className="rounded-xl border border-[#B5090B]/30 bg-[#B5090B]/10 p-8 text-center">
        <h2 className="text-lg font-semibold text-[#B5090B]">Client Workspace Error</h2>
        <p className="mt-2 text-sm text-[#77716A]">
          {error || "Client could not be found or has been removed."}
        </p>
        <Link
          to="/admin"
          className="mt-4 inline-block rounded-lg bg-[#B5090B] px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-[#960709] transition-colors"
        >
          ← Return to Dashboard
        </Link>
      </div>
    );
  }

  const { client, campaigns, calendar_events } = overview;

  return (
    <div className="space-y-6">
      {/* Navigation Breadcrumb */}
      <div className="flex items-center gap-2 text-xs font-medium text-[#77716A]">
        <Link to="/admin" className="hover:text-[#B5090B] transition-colors">
          Dashboard
        </Link>
        <span>/</span>
        <span className="text-[#292929] font-semibold">{client.name}</span>
      </div>

      {/* Client Header Card */}
      <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-6">
        <div className="flex flex-col gap-6 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-4">
            {client.logo_url ? (
              <img
                src={client.logo_url}
                alt={`${client.name} logo`}
                className="h-16 w-16 rounded-xl border border-[#E7E2DA] object-contain p-1 bg-white"
              />
            ) : (
              <div className="flex h-16 w-16 items-center justify-center rounded-xl bg-[#FBF2F2] text-2xl font-bold text-[#B5090B]">
                {client.name.charAt(0).toUpperCase()}
              </div>
            )}

            <div>
              <div className="flex items-center gap-3">
                <h1 className="text-2xl font-semibold tracking-tight text-[#292929]">
                  {client.business_name || client.name}
                </h1>
                <span
                  className={`rounded-md px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider ${
                    client.status === "active"
                      ? "bg-[#16845B]/10 text-[#16845B]"
                      : "bg-[#77716A]/10 text-[#77716A]"
                  }`}
                >
                  {client.status.toUpperCase()}
                </span>
              </div>
              <p className="mt-1 text-sm text-[#77716A]">
                Contact: <strong className="text-[#292929]">{client.name}</strong> • {client.location || "Location not set"}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => setEditingClient(client)}
              className="rounded-lg border border-[#E7E2DA] bg-white px-4 py-2 text-sm font-medium text-[#292929] hover:bg-[#F3EFE8] transition-colors cursor-pointer"
            >
              Edit Profile
            </button>
            <button
              type="button"
              onClick={() => setShowAddCampaign(true)}
              className="rounded-lg bg-[#B5090B] px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-[#960709] transition-colors cursor-pointer"
            >
              + Add Campaign
            </button>
          </div>
        </div>

        {/* Quick KPI Bar */}
        <div className="mt-6 grid grid-cols-2 gap-4 border-t border-[#E7E2DA] pt-6 sm:grid-cols-3 lg:grid-cols-6">
          <div className="rounded-lg bg-[#F3EFE8] border border-[#E7E2DA] p-3 text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">Active Campaigns</span>
            <p className="mt-1 text-xl font-semibold text-[#292929]">
              {overview.active_campaigns} / {overview.total_campaigns}
            </p>
          </div>
          <div className="rounded-lg bg-[#F3EFE8] border border-[#E7E2DA] p-3 text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">Total Leads</span>
            <p className="mt-1 text-xl font-semibold text-[#292929]">
              {overview.total_leads}
            </p>
          </div>
          <div className="rounded-lg bg-[#F3EFE8] border border-[#E7E2DA] p-3 text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">New Enquiries</span>
            <p className="mt-1 text-xl font-semibold text-[#D99127]">
              {overview.pending_leads}
            </p>
          </div>
          <div className="rounded-lg bg-[#F3EFE8] border border-[#E7E2DA] p-3 text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">Reels Target</span>
            <p className="mt-1 text-xl font-semibold text-[#292929]">
              {client.monthly_reels_commitment} / mo
            </p>
          </div>
          <div className="rounded-lg bg-[#F3EFE8] border border-[#E7E2DA] p-3 text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">Posts Target</span>
            <p className="mt-1 text-xl font-semibold text-[#292929]">
              {client.monthly_posts_commitment} / mo
            </p>
          </div>
          <div className="rounded-lg bg-[#F3EFE8] border border-[#E7E2DA] p-3 text-center">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">Events Scheduled</span>
            <p className="mt-1 text-xl font-semibold text-[#292929]">
              {overview.calendar_events_count}
            </p>
          </div>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex overflow-x-auto border-b border-[#E7E2DA]">
        {[
          { key: "overview", label: "Client Overview" },
          { key: "campaigns", label: `Campaigns (${campaigns.length})` },
          { key: "leads", label: `Leads (${leadsTotal || overview.total_leads})` },
          { key: "sheets", label: `Connected Sheets (${campaigns.length})` },
          { key: "calendar", label: `Calendar (${calendar_events.length})` },
          { key: "content", label: "Reels & Posts" },
        ].map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveTab(tab.key as typeof activeTab)}
            className={`whitespace-nowrap border-b-2 px-5 py-3 text-sm font-medium transition cursor-pointer ${
              activeTab === tab.key
                ? "border-[#B5090B] text-[#B5090B] font-semibold"
                : "border-transparent text-[#77716A] hover:text-[#292929]"
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Tab Content */}

      {/* 1. Client Overview & Profile */}
      {activeTab === "overview" && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
          {/* Profile Card */}
          <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-6">
            <h2 className="text-base font-semibold text-[#292929] border-b border-[#E7E2DA] pb-3">
              Client Business Profile
            </h2>
            <dl className="mt-4 space-y-3 text-sm">
              <div className="flex justify-between py-1.5 border-b border-[#E7E2DA]/50">
                <dt className="text-[#77716A]">Business / Company</dt>
                <dd className="font-semibold text-[#292929]">{client.business_name || "—"}</dd>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#E7E2DA]/50">
                <dt className="text-[#77716A]">Primary Contact</dt>
                <dd className="font-semibold text-[#292929]">{client.name}</dd>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#E7E2DA]/50">
                <dt className="text-[#77716A]">Location</dt>
                <dd className="font-semibold text-[#292929]">{client.location || "—"}</dd>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#E7E2DA]/50">
                <dt className="text-[#77716A]">Contact Number</dt>
                <dd className="font-semibold text-[#292929]">{client.contact_number || "—"}</dd>
              </div>
              <div className="flex justify-between py-1.5 border-b border-[#E7E2DA]/50">
                <dt className="text-[#77716A]">Onboarding / Joining Date</dt>
                <dd className="font-semibold text-[#292929]">{formatDateOnly(client.joining_date)}</dd>
              </div>
              <div className="flex justify-between py-1.5">
                <dt className="text-[#77716A]">Account Created</dt>
                <dd className="text-[#77716A]">{formatDateOnly(client.created_at)}</dd>
              </div>
            </dl>
          </div>

          {/* Social Media Commitments Card */}
          <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-6">
            <h2 className="text-base font-semibold text-[#292929] border-b border-[#E7E2DA] pb-3">
              Deliverables & Commitments
            </h2>
            <div className="mt-4 grid grid-cols-2 gap-4">
              <div className="rounded-xl border border-[#B5090B]/20 bg-[#FBF2F2] p-4">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#B5090B]">
                  Monthly Reels
                </span>
                <p className="mt-2 text-2xl font-semibold text-[#B5090B]">
                  {client.monthly_reels_commitment}
                </p>
                <p className="mt-1 text-xs text-[#77716A]">Contracted reels per month</p>
              </div>

              <div className="rounded-xl border border-[#E7E2DA] bg-[#F3EFE8] p-4">
                <span className="text-xs font-semibold uppercase tracking-wider text-[#292929]">
                  Monthly Posts
                </span>
                <p className="mt-2 text-2xl font-semibold text-[#292929]">
                  {client.monthly_posts_commitment}
                </p>
                <p className="mt-1 text-xs text-[#77716A]">Contracted posts per month</p>
              </div>
            </div>

            <div className="mt-6 rounded-xl border border-[#E7E2DA] bg-[#F3EFE8] p-4 text-xs text-[#77716A]">
              <p className="font-semibold text-[#292929]">Status & Governance</p>
              <p className="mt-1">
                Account status is <strong className="text-[#292929]">{client.status.toUpperCase()}</strong>.
                {client.status === "inactive" && " Client access and campaign ingestion are currently suspended."}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* 2. Campaigns Tab */}
      {activeTab === "campaigns" && (
        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E7E2DA] px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-[#292929]">Client Campaigns</h2>
              <p className="mt-0.5 text-xs text-[#77716A]">
                Marketing campaigns currently assigned to {client.name}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setShowAddCampaign(true)}
              className="rounded-lg bg-[#B5090B] px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-[#960709] transition-colors cursor-pointer"
            >
              + Create Campaign
            </button>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-[#F3EFE8] text-xs font-semibold uppercase tracking-wider text-[#77716A] border-b border-[#E7E2DA]">
                <tr>
                  <th className="px-6 py-3">Campaign</th>
                  <th className="px-6 py-3">Status</th>
                  <th className="px-6 py-3">Sync Interval</th>
                  <th className="px-6 py-3">Last Synced</th>
                  <th className="px-6 py-3">Google Sheet</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E2DA]">
                {campaigns.length === 0 ? (
                  <tr>
                    <td colSpan={5} className="py-12 text-center text-sm text-[#77716A]">
                      No campaigns created for this client yet.
                    </td>
                  </tr>
                ) : (
                  campaigns.map((camp) => (
                    <tr key={camp.id} className="hover:bg-[#F3EFE8]/50 transition-colors">
                      <td className="px-6 py-4 font-semibold text-[#292929]">
                        {camp.name}
                      </td>
                      <td className="px-6 py-4">
                        <span
                          className={`inline-block rounded-md px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider ${
                            camp.status === "active"
                              ? "bg-[#16845B]/10 text-[#16845B]"
                              : camp.status === "paused"
                              ? "bg-[#D99127]/10 text-[#D99127]"
                              : "bg-[#77716A]/10 text-[#77716A]"
                          }`}
                        >
                          {camp.status}
                        </span>
                      </td>
                      <td className="px-6 py-4 text-[#292929]">
                        Every {camp.sync_interval_minutes} mins
                      </td>
                      <td className="px-6 py-4 text-[#77716A]">
                        {formatDate(camp.last_synced_at)}
                      </td>
                      <td className="px-6 py-4">
                        <a
                          href={camp.sheet_url}
                          target="_blank"
                          rel="noreferrer"
                          className="font-medium text-[#B5090B] hover:underline"
                        >
                          Open Sheet ↗
                        </a>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* 3. Leads Tab */}
      {activeTab === "leads" && (
        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] overflow-hidden">
          <div className="flex items-center justify-between border-b border-[#E7E2DA] px-6 py-4">
            <div>
              <h2 className="text-base font-semibold text-[#292929]">Client Leads</h2>
              <p className="mt-0.5 text-xs text-[#77716A]">
                Real-time captured leads across all campaigns for this client
              </p>
            </div>
            <span className="text-xs font-semibold text-[#77716A]">
              Total: {leadsTotal || overview.total_leads}
            </span>
          </div>

          {leadsLoading ? (
            <div className="py-12 text-center text-sm text-[#77716A]">
              Loading leads...
            </div>
          ) : leads.length === 0 ? (
            <div className="py-12 text-center text-sm text-[#77716A]">
              No leads recorded for this client yet.
            </div>
          ) : (
            <>
              {/* Desktop Table */}
              <div className="hidden md:block w-full">
                <table className="w-full table-fixed divide-y divide-[#E7E2DA] text-left text-sm">
                  <thead className="bg-[#F3EFE8] text-xs font-semibold uppercase tracking-wider text-[#77716A]">
                    <tr>
                      <th className="w-[18%] px-4 py-3">Date</th>
                      <th className="w-[24%] px-4 py-3">Lead Name</th>
                      <th className="w-[20%] px-4 py-3">Phone</th>
                      <th className="w-[18%] px-4 py-3">Area</th>
                      <th className="w-[10%] px-4 py-3">Platform</th>
                      <th className="w-[10%] px-4 py-3">Response</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#E7E2DA]">
                    {leads.map((lead) => (
                      <tr key={lead.id} className="hover:bg-[#F3EFE8]/50 transition-colors">
                        <td className="px-4 py-3 text-xs text-[#77716A] truncate" title={formatDate(lead.created_time || lead.created_at)}>
                          {formatDate(lead.created_time || lead.created_at)}
                        </td>
                        <td className="px-4 py-3 font-semibold text-[#292929] truncate" title={lead.full_name || "—"}>
                          {lead.full_name || "—"}
                        </td>
                        <td className="px-4 py-3 text-[#292929] truncate" title={lead.phone_number || "—"}>
                          {lead.phone_number || "—"}
                        </td>
                        <td className="px-4 py-3 text-[#292929] truncate" title={lead.area || "—"}>
                          {lead.area || "—"}
                        </td>
                        <td className="px-4 py-3 text-xs">
                          <span className="rounded-md bg-[#F3EFE8] px-2 py-0.5 font-semibold text-[#292929]">
                            {lead.platform || "Meta"}
                          </span>
                        </td>
                        <td className="px-4 py-3 text-xs font-medium text-[#77716A] truncate" title={lead.response || "Not contacted"}>
                          {lead.response ? lead.response.replaceAll("_", " ") : "Not contacted"}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Card View */}
              <div className="block md:hidden divide-y divide-[#E7E2DA]">
                {leads.map((lead) => (
                  <div key={lead.id} className="p-4 space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <h4 className="font-semibold text-sm text-[#292929] truncate">
                        {lead.full_name || "—"}
                      </h4>
                      <span className="rounded-md bg-[#F3EFE8] px-2 py-0.5 text-xs font-semibold text-[#292929]">
                        {lead.platform || "Meta"}
                      </span>
                    </div>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div>
                        <span className="text-[#77716A] block">Phone:</span>
                        <span className="text-[#292929] font-medium">{lead.phone_number || "—"}</span>
                      </div>
                      <div>
                        <span className="text-[#77716A] block">Area:</span>
                        <span className="text-[#292929] font-medium">{lead.area || "—"}</span>
                      </div>
                    </div>
                    <div className="flex items-center justify-between pt-2 border-t border-[#E7E2DA] text-xs">
                      <span className="text-[#77716A]">{formatDate(lead.created_time || lead.created_at)}</span>
                      <span className="text-[#292929] font-medium capitalize">{lead.response ? lead.response.replaceAll("_", " ") : "Not contacted"}</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}

      {/* 4. Connected Sheets Tab */}
      {activeTab === "sheets" && (
        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-6">
          <h2 className="text-base font-semibold text-[#292929] border-b border-[#E7E2DA] pb-3">
            Connected Google Spreadsheets
          </h2>
          <p className="mt-1 text-xs text-[#77716A]">
            Each campaign synchronizes from its dedicated Google Sheet tab with atomic locking.
          </p>

          <div className="mt-6 space-y-4">
            {campaigns.length === 0 ? (
              <div className="py-12 text-center text-sm text-[#77716A]">
                No Google Sheets connected to this client.
              </div>
            ) : (
              campaigns.map((camp) => (
                <div
                  key={camp.id}
                  className="rounded-xl border border-[#E7E2DA] p-4 transition hover:border-[#B5090B]/40"
                >
                  <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
                    <div>
                      <h3 className="font-semibold text-sm text-[#292929]">{camp.name}</h3>
                      <p className="mt-1 text-xs text-[#77716A]">
                        Spreadsheet ID: <code className="rounded bg-[#F3EFE8] border border-[#E7E2DA] px-1 py-0.5 text-[#292929]">{camp.spreadsheet_id}</code>
                        {camp.worksheet_gid && ` • GID: ${camp.worksheet_gid}`}
                      </p>
                    </div>
                    <a
                      href={camp.sheet_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E2DA] bg-[#F3EFE8] px-3 py-1.5 text-xs font-medium text-[#B5090B] hover:bg-[#FBF2F2] transition-colors"
                    >
                      Open Google Sheet ↗
                    </a>
                  </div>
                  <div className="mt-3 flex items-center gap-4 text-xs text-[#77716A] border-t border-[#E7E2DA] pt-2">
                    <span>Sync Interval: Every {camp.sync_interval_minutes} mins</span>
                    <span>Last Synced: {formatDate(camp.last_synced_at)}</span>
                    <span className="capitalize">Status: {camp.status}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* 5. Calendar Tab */}
      {activeTab === "calendar" && (
        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between border-b border-[#E7E2DA] pb-4">
            <div>
              <div className="flex items-center gap-3">
                <h2 className="text-base font-semibold text-[#292929]">
                  Client Marketing Calendar
                </h2>
                <span className="rounded-md bg-[#FBF2F2] px-2.5 py-0.5 text-xs font-semibold text-[#B5090B]">
                  {calendar_events.length} Events
                </span>
              </div>
              <p className="mt-0.5 text-xs text-[#777777]">
                Manage video shoots, editing milestones, and campaign launches for {client.name}.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <button
                type="button"
                onClick={() => setShowImportExcel(true)}
                className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E2DA] bg-white px-3.5 py-2 text-xs font-medium text-[#292929] hover:bg-[#F3EFE8] transition cursor-pointer"
              >
                <span>📥 Import Excel (.xlsx)</span>
              </button>
              <button
                type="button"
                onClick={() => setShowAddEvent(true)}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#B5090B] px-3.5 py-2 text-xs font-medium text-white shadow-xs hover:bg-[#960709] transition cursor-pointer"
              >
                <span>+ Add Event</span>
              </button>
            </div>
          </div>

          <div className="mt-6 space-y-3">
            {calendar_events.length === 0 ? (
              <div className="py-16 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#FBF2F2] text-[#B5090B] mb-3 text-xl font-bold">
                  📅
                </div>
                <h3 className="text-sm font-semibold text-[#292929]">
                  No Calendar Events Scheduled
                </h3>
                <p className="mt-1 text-xs text-[#77716A] max-w-sm mx-auto">
                  Add shoots, editing milestones, and campaign launch dates manually or import an Excel schedule.
                </p>
                <div className="mt-5 flex items-center justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => setShowAddEvent(true)}
                    className="rounded-lg bg-[#B5090B] px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-[#960709] transition"
                  >
                    + Create First Event
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowImportExcel(true)}
                    className="rounded-lg border border-[#E7E2DA] bg-white px-4 py-2 text-xs font-medium text-[#292929] hover:bg-[#F3EFE8] transition"
                  >
                    Import Excel
                  </button>
                </div>
              </div>
            ) : (
              <div className="divide-y divide-[#E7E2DA]">
                {calendar_events.map((evt) => {
                  const badge = getEventTypeBadge(evt.event_type);
                  const timeRange = formatTimeRange(evt.start_time, evt.end_time);

                  return (
                    <div
                      key={evt.id}
                      className="py-3.5 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 hover:bg-[#F3EFE8]/50 px-2 rounded-lg transition"
                    >
                      <div className="flex items-start gap-4">
                        <div className="w-16 shrink-0 text-center rounded-lg bg-[#F3EFE8] border border-[#E7E2DA] p-2">
                          <span className="block text-3xs font-bold text-[#77716A] uppercase">
                            {new Date(evt.event_date).toLocaleString("default", { month: "short" })}
                          </span>
                          <span className="block text-base font-semibold text-[#292929] leading-tight">
                            {new Date(evt.event_date).getDate()}
                          </span>
                        </div>

                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-semibold text-sm text-[#292929]">
                              {evt.title}
                            </span>
                            <span
                              className={`rounded-md border px-2 py-0.5 text-2xs font-semibold uppercase ${badge.badgeClass}`}
                            >
                              {badge.label}
                            </span>
                          </div>

                          {timeRange && (
                            <p className="mt-1 text-xs text-[#77716A]">
                              🕒 {timeRange}
                            </p>
                          )}

                          {evt.description && (
                            <p className="mt-1 text-xs text-[#77716A] max-w-xl">
                              {evt.description}
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-2 self-end sm:self-center shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingEvent(evt as unknown as ClientCalendarEventItem)}
                          className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#B5090B] hover:bg-[#FBF2F2] transition cursor-pointer"
                        >
                          Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDeleteEvent(evt.id, evt.title)}
                          className="rounded-lg px-2.5 py-1.5 text-xs font-semibold text-[#B5090B] hover:bg-[#FBF2F2] transition cursor-pointer"
                        >
                          Delete
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* 6. Reels & Posts Tab */}
      {activeTab === "content" && (
        <AdminContentStudio
          clientId={client.id}
          client={client}
          onRefreshWorkspace={() => void loadWorkspace()}
        />
      )}

      {/* Edit Client Modal */}
      {editingClient && (
        <EditClientModal
          client={editingClient}
          onClose={() => setEditingClient(null)}
          onClientUpdated={handleClientUpdated}
        />
      )}

      {/* Add Campaign Modal */}
      {showAddCampaign && (
        <CampaignModal
          clients={[client]}
          campaign={null}
          onClose={() => setShowAddCampaign(false)}
          onSaved={handleCampaignSaved}
        />
      )}

      {/* Add / Edit Calendar Event Modal */}
      {(showAddEvent || editingEvent) && (
        <AdminEventModal
          clientId={client.id}
          event={editingEvent}
          onClose={() => {
            setShowAddEvent(false);
            setEditingEvent(null);
          }}
          onSaved={() => {
            setShowAddEvent(false);
            setEditingEvent(null);
            void loadWorkspace();
          }}
        />
      )}

      {/* Excel Calendar Import Modal */}
      {showImportExcel && (
        <ExcelCalendarImportModal
          clientId={client.id}
          onClose={() => setShowImportExcel(false)}
          onImportCompleted={() => {
            void loadWorkspace();
          }}
        />
      )}
    </div>
  );
}
