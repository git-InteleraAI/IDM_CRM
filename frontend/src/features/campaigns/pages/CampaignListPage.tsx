import { useEffect, useMemo, useState } from "react";
import {
  clientService,
  type Client,
} from "../../clients/services/client.service";
import CampaignModal from "../components/CampaignModal";
import { campaignService } from "../services/campaign.service";
import type {
  Campaign,
  CampaignStatus,
} from "../types/campaign.types";

export default function CampaignListPage() {
  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [clients, setClients] = useState<Client[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showModal, setShowModal] = useState(false);
  const [editingCampaign, setEditingCampaign] =
    useState<Campaign | null>(null);
  const [updatingCampaignId, setUpdatingCampaignId] = useState<string | null>(
    null
  );
  const [actionError, setActionError] = useState<string | null>(null);

  const fetchData = async () => {
    try {
      setLoading(true);
      setError(null);

      const [campaignData, clientData] = await Promise.all([
        campaignService.getAllCampaigns(),
        clientService.getAllClients(),
      ]);

      setCampaigns(campaignData);
      setClients(clientData);
    } catch (err) {
      console.error("Failed to load campaigns:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load campaigns."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void fetchData();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, []);

  const filteredCampaigns = useMemo(() => {
    return campaigns.filter((campaign) => {
      const clientName =
        clients.find((client) => client.id === campaign.client_id)
          ?.name ?? "";

      const matchesSearch =
        campaign.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
        clientName.toLowerCase().includes(searchTerm.toLowerCase());

      const matchesStatus =
        statusFilter === "all" || campaign.status === statusFilter;

      return matchesSearch && matchesStatus;
    });
  }, [campaigns, clients, searchTerm, statusFilter]);

  const draftCount = campaigns.filter(
    (campaign) => campaign.status === "draft"
  ).length;

  const activeCount = campaigns.filter(
    (campaign) => campaign.status === "active"
  ).length;

  const completedCount = campaigns.filter(
    (campaign) => campaign.status === "completed"
  ).length;

  const handleSaved = (savedCampaign: Campaign) => {
    setCampaigns((previous) => {
      const exists = previous.some(
        (campaign) => campaign.id === savedCampaign.id
      );

      if (exists) {
        return previous.map((campaign) =>
          campaign.id === savedCampaign.id ? savedCampaign : campaign
        );
      }

      return [savedCampaign, ...previous];
    });
  };

  const handleStatusChange = async (
    campaign: Campaign,
    newStatus: CampaignStatus
  ) => {
    if (campaign.status === newStatus || updatingCampaignId) return;

    const confirmed = window.confirm(
      `Change "${campaign.name}" status to ${newStatus}?`
    );

    if (!confirmed) return;

    try {
      setUpdatingCampaignId(campaign.id);
      setActionError(null);
      const updated = await campaignService.updateCampaignStatus(
        campaign.id,
        newStatus
      );

      setCampaigns((previous) =>
        previous.map((item) =>
          item.id === updated.id ? updated : item
        )
      );
    } catch (err) {
      console.error("Failed to update campaign status:", err);
      const msg =
        err instanceof Error
          ? err.message
          : "Unable to update campaign status.";
      setActionError(msg);
      window.alert(msg);
    } finally {
      setUpdatingCampaignId(null);
    }
  };

  const handleDelete = async (campaign: Campaign) => {
    if (updatingCampaignId) return;

    const confirmed = window.confirm(
      `Delete campaign "${campaign.name}"?\n\nNote: If this campaign already contains leads, it cannot be deleted and should be set to "Completed" instead.`
    );

    if (!confirmed) return;

    try {
      setUpdatingCampaignId(campaign.id);
      setActionError(null);
      await campaignService.deleteCampaign(campaign.id);

      setCampaigns((previous) =>
        previous.filter((item) => item.id !== campaign.id)
      );
    } catch (err) {
      console.error("Failed to delete campaign:", err);
      const msg =
        err instanceof Error
          ? err.message
          : "Unable to delete campaign.";
      setActionError(msg);
      window.alert(msg);
    } finally {
      setUpdatingCampaignId(null);
    }
  };

  const formatDate = (date: string | null) => {
    if (!date) return "Never";

    return new Date(date).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  };

  const getStatusClass = (status: CampaignStatus) => {
    switch (status) {
      case "active":
        return "bg-[#16845B]/10 text-[#16845B]";
      case "completed":
        return "bg-[#77716A]/10 text-[#77716A]";
      default:
        return "bg-[#D99127]/10 text-[#D99127]";
    }
  };

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#292929]">
            Campaign Management
          </h1>
          <p className="mt-1 text-sm text-[#77716A]">
            Create and manage client campaigns and synchronized Google Sheets connections.
          </p>
        </div>

        <button
          type="button"
          onClick={() => {
            setEditingCampaign(null);
            setShowModal(true);
          }}
          disabled={clients.every((client) => client.status !== "active")}
          className="inline-flex items-center justify-center rounded-lg bg-[#B5090B] px-4 py-2 text-sm font-medium text-white shadow-xs transition hover:bg-[#960709] disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
        >
          + Create Campaign
        </button>
      </div>

      {/* Statistics */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">Total Campaigns</p>
          <h2 className="mt-1 text-2xl font-semibold text-[#292929] tabular-nums">
            {campaigns.length}
          </h2>
          <p className="mt-1 text-xs text-[#77716A]">Across all clients</p>
        </div>

        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#16845B]">Active</p>
          <h2 className="mt-1 text-2xl font-semibold text-[#16845B] tabular-nums">
            {activeCount}
          </h2>
          <p className="mt-1 text-xs text-[#16845B]">Live sync active</p>
        </div>

        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#D99127]">Draft</p>
          <h2 className="mt-1 text-2xl font-semibold text-[#D99127] tabular-nums">
            {draftCount}
          </h2>
          <p className="mt-1 text-xs text-[#D99127]">Pending launch</p>
        </div>

        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">Completed</p>
          <h2 className="mt-1 text-2xl font-semibold text-[#77716A] tabular-nums">
            {completedCount}
          </h2>
          <p className="mt-1 text-xs text-[#77716A]">Archived / Finished</p>
        </div>
      </div>

      {/* Action Error Alert */}
      {actionError && (
        <div className="rounded-xl border border-[#B5090B]/30 bg-[#B5090B]/10 p-4 text-xs text-[#B5090B]">
          <div className="flex items-center justify-between">
            <p className="font-semibold">{actionError}</p>
            <button
              type="button"
              onClick={() => setActionError(null)}
              className="text-xs font-semibold text-[#B5090B] hover:underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Campaign Table */}
      <div className="overflow-hidden rounded-xl border border-[#E7E2DA] bg-[#FFFFFF]">
        <div className="flex flex-col gap-4 border-b border-[#E7E2DA] p-5 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="text-base font-semibold text-[#292929]">
              All Campaigns
            </h2>
            <p className="mt-0.5 text-xs text-[#77716A]">
              Each campaign links to a distinct Google Sheet with periodic background sync.
            </p>
          </div>

          <div className="flex flex-col gap-2.5 sm:flex-row">
            <input
              type="search"
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Search campaigns or clients..."
              className="rounded-lg border border-[#E7E2DA] bg-[#F3EFE8] px-3.5 py-2 text-sm text-[#292929] placeholder:text-[#77716A] focus:bg-[#FFFFFF] focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] outline-none transition"
            />

            <select
              value={statusFilter}
              onChange={(event) => setStatusFilter(event.target.value)}
              className="rounded-lg border border-[#E7E2DA] bg-[#F3EFE8] px-3.5 py-2 text-sm text-[#292929] font-medium focus:bg-[#FFFFFF] focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] outline-none transition cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="draft">Draft</option>
              <option value="active">Active</option>
              <option value="completed">Completed</option>
            </select>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-[#F3EFE8] text-xs font-semibold uppercase tracking-wider text-[#77716A] border-b border-[#E7E2DA]">
              <tr>
                <th className="px-5 py-3 font-semibold">Campaign</th>
                <th className="px-5 py-3 font-semibold">Client</th>
                <th className="px-5 py-3 font-semibold">Status</th>
                <th className="px-5 py-3 font-semibold">Sync Interval</th>
                <th className="px-5 py-3 font-semibold">Last Synced</th>
                <th className="px-5 py-3 text-right font-semibold">Actions</th>
              </tr>
            </thead>

            <tbody>
              {loading ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center text-sm text-[#77716A]">
                    Loading campaigns...
                  </td>
                </tr>
              ) : error ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center">
                    <p className="font-semibold text-[#B5090B]">
                      Failed to load campaigns
                    </p>
                    <p className="mt-1 text-xs text-[#77716A]">{error}</p>
                    <button
                      type="button"
                      onClick={() => void fetchData()}
                      className="mt-3 text-xs font-semibold text-[#B5090B] hover:underline cursor-pointer"
                    >
                      Try again
                    </button>
                  </td>
                </tr>
              ) : filteredCampaigns.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center">
                    <h3 className="font-semibold text-[#292929]">
                      No campaigns found
                    </h3>
                    <p className="mt-1 text-xs text-[#77716A]">
                      {searchTerm || statusFilter !== "all"
                        ? "Try changing your search or filters."
                        : "Create your first campaign to get started."}
                    </p>
                  </td>
                </tr>
              ) : (
                filteredCampaigns.map((campaign) => {
                  const client = clients.find(
                    (item) => item.id === campaign.client_id
                  );

                  return (
                    <tr
                      key={campaign.id}
                      className="border-t border-[#E7E2DA] hover:bg-[#F3EFE8]/50 transition"
                    >
                      <td className="px-5 py-3.5">
                        <p className="font-semibold text-sm text-[#292929]">
                          {campaign.name}
                        </p>
                        <a
                          href={campaign.sheet_url}
                          target="_blank"
                          rel="noreferrer"
                          className="mt-0.5 inline-block max-w-48 truncate text-xs text-[#B5090B] hover:underline font-medium"
                          title={campaign.sheet_url}
                        >
                          Open Google Sheet ↗
                        </a>
                      </td>

                      <td className="px-5 py-3.5 text-[#292929] font-medium text-sm">
                        {client?.name ?? "Unknown client"}
                      </td>

                      <td className="px-5 py-3.5">
                        <span
                          className={`inline-block rounded-md px-2.5 py-0.5 text-xs font-semibold uppercase tracking-wider ${getStatusClass(
                            campaign.status
                          )}`}
                        >
                          {campaign.status}
                        </span>
                      </td>

                      <td className="px-5 py-3.5 text-[#77716A] text-sm">
                        Every {campaign.sync_interval_minutes} min
                      </td>

                      <td className="px-5 py-3.5 text-[#77716A] text-sm">
                        {formatDate(campaign.last_synced_at)}
                      </td>

                      <td className="px-5 py-3.5">
                        <div className="flex flex-col items-end gap-1.5">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => {
                                setEditingCampaign(campaign);
                                setShowModal(true);
                              }}
                              disabled={updatingCampaignId === campaign.id}
                              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[#B5090B] hover:bg-[#FBF2F2] disabled:cursor-not-allowed disabled:opacity-50 transition cursor-pointer"
                            >
                              Edit
                            </button>

                            <button
                              type="button"
                              onClick={() => void handleDelete(campaign)}
                              disabled={updatingCampaignId === campaign.id}
                              className="rounded-lg px-2.5 py-1 text-xs font-semibold text-[#B5090B] hover:bg-[#FBF2F2] disabled:cursor-not-allowed disabled:opacity-50 transition cursor-pointer"
                            >
                              {updatingCampaignId === campaign.id
                                ? "Processing..."
                                : "Delete"}
                            </button>
                          </div>

                          <select
                            aria-label={`Change status for ${campaign.name}`}
                            value={campaign.status}
                            disabled={updatingCampaignId === campaign.id}
                            onChange={(event) =>
                              void handleStatusChange(
                                campaign,
                                event.target.value as CampaignStatus
                              )
                            }
                            className="max-w-32 rounded-lg border border-[#E7E2DA] bg-white px-2 py-1 text-xs font-medium text-[#292929] focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] outline-none disabled:cursor-not-allowed disabled:opacity-50 cursor-pointer"
                          >
                            <option value="draft">Draft</option>
                            <option value="active">Active</option>
                            <option value="completed">Completed</option>
                          </select>
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Create / Edit Campaign Modal */}
      {showModal && (
        <CampaignModal
          clients={clients}
          campaign={editingCampaign}
          onClose={() => {
            setShowModal(false);
            setEditingCampaign(null);
          }}
          onSaved={handleSaved}
        />
      )}
    </div>
  );
}
