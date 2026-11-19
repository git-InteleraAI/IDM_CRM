import { useCallback, useEffect, useState } from "react";
import {
  leadService,
  type Lead,
  type LeadListResponse,
} from "../services/lead.service";

function formatDate(value: string | null): string {
  if (!value) return "—";

  const date = new Date(value);

  return Number.isNaN(date.getTime())
    ? value
    : date.toLocaleString("en-IN", {
        dateStyle: "medium",
        timeStyle: "short",
      });
}

function LeadDetails({
  lead,
  onClose,
}: {
  lead: Lead;
  onClose: () => void;
}) {
  const details: [string, string | null | undefined][] = [
    ["Name", lead.full_name],
    ["Phone", lead.phone_number],
    ["Email", lead.email],
    ["Area", lead.area],
    ["Platform", lead.platform?.toUpperCase()],
    ["Lead created", formatDate(lead.created_time)],
    ["Source status", lead.source_status],
    ["Priority", lead.priority],
    ["Campaign ID", lead.campaign_id],
    ["Source Lead ID", lead.source_lead_id],
    ["Meta campaign", lead.meta_campaign_name],
    ["Ad set", lead.adset_name],
    ["Ad", lead.ad_name],
    ["Form", lead.form_name],
    ["Call completed", lead.call_done_date],
    ["Response", lead.response],
    ["Reviewed at", formatDate(lead.reviewed_at)],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#292929]/50 backdrop-blur-xs p-4">
      <div className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-2xl bg-[#FFFFFF] shadow-xl border border-[#E7E2DA]">
        <div className="sticky top-0 flex items-center justify-between border-b border-[#E7E2DA] bg-[#FFFFFF] px-6 py-4">
          <div>
            <h2 className="text-lg font-semibold text-[#292929]">
              Lead Details
            </h2>
            <p className="text-xs text-[#77716A]">
              Contact and source information
            </p>
          </div>

          <button
            onClick={onClose}
            className="rounded-lg p-2 text-[#77716A] hover:bg-[#F3EFE8] hover:text-[#292929] transition-colors cursor-pointer"
            aria-label="Close details"
          >
            ✕
          </button>
        </div>

        <div className="grid gap-5 p-6 sm:grid-cols-2">
          {details.map(([label, value]) => (
            <div key={label} className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">
                {label}
              </p>
              <p className="mt-1 break-words text-sm text-[#292929]">
                {value || "—"}
              </p>
            </div>
          ))}

          <div className="sm:col-span-2">
            <p className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">
              Comments
            </p>
            <p className="mt-1 whitespace-pre-wrap text-sm text-[#292929]">
              {lead.comments || "—"}
            </p>
          </div>

          {lead.raw_data && (
            <details className="sm:col-span-2">
              <summary className="cursor-pointer text-sm font-semibold text-[#B5090B] hover:text-[#960709]">
                View original source data
              </summary>

              <pre className="mt-3 max-h-64 overflow-auto rounded-lg bg-[#292929] p-4 text-xs text-white">
                {JSON.stringify(lead.raw_data, null, 2)}
              </pre>
            </details>
          )}
        </div>
      </div>
    </div>
  );
}

export default function AdminLeadManagementPage() {
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState("");
  const [campaignId, setCampaignId] = useState("");
  const [clientId, setClientId] = useState("");
  const [page, setPage] = useState(1);

  const [data, setData] = useState<LeadListResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [selectedLead, setSelectedLead] = useState<Lead | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);

  const loadLeads = useCallback(async () => {
    setLoading(true);
    setError(null);

    try {
      const result = await leadService.getLeads({
        search,
        campaign_id: campaignId,
        client_id: clientId,
        page,
        page_size: 25,
      });

      setData(result);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load leads."
      );
    } finally {
      setLoading(false);
    }
  }, [search, campaignId, clientId, page]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadLeads();
    }, 0);

    return () => window.clearTimeout(timeoutId);
  }, [loadLeads]);

  async function openLead(leadId: string) {
    setDetailLoading(true);
    setError(null);

    try {
      const lead = await leadService.getLead(leadId);
      setSelectedLead(lead);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to load lead details."
      );
    } finally {
      setDetailLoading(false);
    }
  }

  function applyFilters() {
    setPage(1);
    setSearch(searchInput);
  }

  function clearFilters() {
    setSearchInput("");
    setSearch("");
    setCampaignId("");
    setClientId("");
    setPage(1);
  }

  return (
    <div className="space-y-6">
      {/* Page heading */}
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-end">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-[#292929]">
            Lead Management
          </h1>

          <p className="mt-1 text-sm text-[#77716A]">
            Review and inspect leads imported from connected campaigns.
          </p>
        </div>

        <button
          onClick={() => void loadLeads()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-[#E7E2DA] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#292929] shadow-xs hover:bg-[#F3EFE8] transition-colors cursor-pointer"
        >
          ↻ Refresh
        </button>
      </div>

      {/* Summary cards */}
      <div className="grid gap-4 sm:grid-cols-3">
        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">Total leads</p>
          <p className="mt-1 text-2xl font-semibold text-[#292929]">
            {data?.total ?? "—"}
          </p>
        </div>

        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">Current page</p>
          <p className="mt-1 text-2xl font-semibold text-[#292929]">
            {data
              ? `${data.page} / ${Math.max(data.total_pages, 1)}`
              : "—"}
          </p>
        </div>

        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-5">
          <p className="text-xs font-semibold uppercase tracking-wider text-[#77716A]">Records shown</p>
          <p className="mt-1 text-2xl font-semibold text-[#292929]">
            {data?.items.length ?? "—"}
          </p>
        </div>
      </div>

      {/* Search and filters */}
      <section className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-5">
        <h2 className="text-base font-semibold text-[#292929]">
          Search and filters
        </h2>

        <div className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-4">
          <input
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") applyFilters();
            }}
            placeholder="Search name, phone or email"
            className="rounded-lg border border-[#E7E2DA] bg-[#F3EFE8] px-3.5 py-2 text-sm text-[#292929] placeholder:text-[#77716A] outline-none transition focus:bg-[#FFFFFF] focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
          />

          <input
            value={campaignId}
            onChange={(event) => setCampaignId(event.target.value)}
            placeholder="Campaign UUID (optional)"
            className="rounded-lg border border-[#E7E2DA] bg-[#F3EFE8] px-3.5 py-2 text-sm text-[#292929] placeholder:text-[#77716A] outline-none transition focus:bg-[#FFFFFF] focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
          />

          <input
            value={clientId}
            onChange={(event) => setClientId(event.target.value)}
            placeholder="Client UUID (admin only)"
            className="rounded-lg border border-[#E7E2DA] bg-[#F3EFE8] px-3.5 py-2 text-sm text-[#292929] placeholder:text-[#77716A] outline-none transition focus:bg-[#FFFFFF] focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
          />

          <div className="flex gap-2">
            <button
              onClick={applyFilters}
              className="flex-1 rounded-lg bg-[#B5090B] px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-[#960709] transition-colors cursor-pointer"
            >
              Apply
            </button>

            <button
              onClick={clearFilters}
              className="rounded-lg border border-[#E7E2DA] bg-[#FFFFFF] px-4 py-2 text-sm font-medium text-[#292929] hover:bg-[#F3EFE8] transition-colors cursor-pointer"
            >
              Clear
            </button>
          </div>
        </div>

        <p className="mt-2 text-xs text-[#77716A]">
          Client and campaign filters accept UUIDs in this first version.
        </p>
      </section>

      {/* Error */}
      {error && (
        <div
          role="alert"
          className="rounded-lg border border-[#B5090B]/30 bg-[#B5090B]/10 px-4 py-3 text-sm font-medium text-[#B5090B]"
        >
          {error}
        </div>
      )}

      {/* Leads table container */}
      <section className="overflow-hidden rounded-xl border border-[#E7E2DA] bg-[#FFFFFF]">
        <div className="flex items-center justify-between border-b border-[#E7E2DA] px-5 py-4">
          <h2 className="text-base font-semibold text-[#292929]">
            All Leads
          </h2>

          <span className="text-xs text-[#77716A]">
            Sorted by lead creation date
          </span>
        </div>

        {loading ? (
          <div className="p-10 text-center text-sm text-[#77716A]">
            Loading leads…
          </div>
        ) : data?.items.length ? (
          <>
            {/* Desktop Table (Carefully allocated column widths, table-fixed, NO horizontal scrollbar) */}
            <div className="hidden md:block w-full">
              <table className="w-full table-fixed divide-y divide-[#E7E2DA] text-left text-sm">
                <thead className="bg-[#F3EFE8] text-xs font-semibold uppercase tracking-wider text-[#77716A]">
                  <tr>
                    <th className="w-[22%] px-4 py-3 font-semibold">Lead</th>
                    <th className="w-[22%] px-4 py-3 font-semibold">Contact</th>
                    <th className="w-[14%] px-4 py-3 font-semibold">Area</th>
                    <th className="w-[11%] px-4 py-3 font-semibold">Platform</th>
                    <th className="w-[13%] px-4 py-3 font-semibold">Lead date</th>
                    <th className="w-[11%] px-4 py-3 font-semibold">Response</th>
                    <th className="w-[7%] px-4 py-3 font-semibold text-right">Action</th>
                  </tr>
                </thead>

                <tbody className="divide-y divide-[#E7E2DA]">
                  {data.items.map((lead) => (
                    <tr key={lead.id} className="hover:bg-[#F3EFE8]/50 transition-colors">
                      {/* Lead */}
                      <td className="px-4 py-3">
                        <p
                          className="font-medium text-sm text-[#292929] truncate"
                          title={lead.full_name || "Unnamed lead"}
                        >
                          {lead.full_name || "Unnamed lead"}
                        </p>
                        <p
                          className="mt-0.5 text-xs text-[#77716A] truncate"
                          title={lead.source_lead_id}
                        >
                          {lead.source_lead_id}
                        </p>
                      </td>

                      {/* Contact */}
                      <td className="px-4 py-3">
                        <p
                          className="text-sm text-[#292929] truncate"
                          title={lead.phone_number || "—"}
                        >
                          {lead.phone_number || "—"}
                        </p>
                        <p
                          className="mt-0.5 text-xs text-[#77716A] truncate"
                          title={lead.email || "—"}
                        >
                          {lead.email || "—"}
                        </p>
                      </td>

                      {/* Area */}
                      <td className="px-4 py-3">
                        <p
                          className="text-sm text-[#292929] truncate"
                          title={lead.area || "—"}
                        >
                          {lead.area || "—"}
                        </p>
                      </td>

                      {/* Platform */}
                      <td className="px-4 py-3">
                        <span className="inline-block rounded-md bg-[#F3EFE8] px-2 py-0.5 text-xs font-semibold text-[#292929] truncate">
                          {lead.platform?.toUpperCase() || "—"}
                        </span>
                      </td>

                      {/* Lead Date */}
                      <td className="px-4 py-3 text-xs text-[#77716A]">
                        <p
                          className="truncate"
                          title={formatDate(lead.created_time)}
                        >
                          {formatDate(lead.created_time)}
                        </p>
                      </td>

                      {/* Response */}
                      <td className="px-4 py-3 text-xs text-[#292929]">
                        <p
                          className="capitalize truncate"
                          title={lead.response || "Not updated"}
                        >
                          {lead.response?.replaceAll("_", " ") || "Not updated"}
                        </p>
                      </td>

                      {/* Action */}
                      <td className="px-4 py-3 text-right">
                        <button
                          onClick={() => void openLead(lead.id)}
                          className="font-semibold text-xs text-[#B5090B] hover:underline transition-colors cursor-pointer"
                        >
                          View
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            {/* Mobile / Tablet List View (Card Presentation instead of forced horizontal scrolling) */}
            <div className="block md:hidden divide-y divide-[#E7E2DA]">
              {data.items.map((lead) => (
                <div key={lead.id} className="p-4 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h4 className="font-semibold text-sm text-[#292929] truncate">
                        {lead.full_name || "Unnamed lead"}
                      </h4>
                      <p className="text-xs text-[#77716A] truncate">
                        {lead.source_lead_id}
                      </p>
                    </div>
                    <span className="shrink-0 rounded-md bg-[#F3EFE8] px-2 py-0.5 text-xs font-semibold text-[#292929]">
                      {lead.platform?.toUpperCase() || "—"}
                    </span>
                  </div>

                  <div className="grid grid-cols-2 gap-2 text-xs pt-1">
                    <div>
                      <span className="text-[#77716A] block">Phone:</span>
                      <span className="text-[#292929] font-medium">{lead.phone_number || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[#77716A] block">Email:</span>
                      <span className="text-[#292929] font-medium truncate block" title={lead.email || "—"}>
                        {lead.email || "—"}
                      </span>
                    </div>
                    <div>
                      <span className="text-[#77716A] block">Area:</span>
                      <span className="text-[#292929] font-medium">{lead.area || "—"}</span>
                    </div>
                    <div>
                      <span className="text-[#77716A] block">Response:</span>
                      <span className="text-[#292929] font-medium capitalize">
                        {lead.response?.replaceAll("_", " ") || "Not updated"}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center justify-between pt-2 border-t border-[#E7E2DA]">
                    <span className="text-xs text-[#77716A]">
                      {formatDate(lead.created_time)}
                    </span>
                    <button
                      onClick={() => void openLead(lead.id)}
                      className="font-semibold text-xs text-[#B5090B] hover:underline"
                    >
                      View details →
                    </button>
                  </div>
                </div>
              ))}
            </div>

            {/* Pagination */}
            <div className="flex flex-col gap-3 border-t border-[#E7E2DA] px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-sm text-[#77716A]">
                Showing {(page - 1) * 25 + 1}–
                {Math.min(page * 25, data.total)} of {data.total} leads
              </p>

              <div className="flex items-center gap-2">
                <button
                  disabled={page <= 1}
                  onClick={() => setPage((value) => value - 1)}
                  className="rounded-lg border border-[#E7E2DA] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#292929] hover:bg-[#F3EFE8] disabled:cursor-not-allowed disabled:opacity-40 transition-colors"
                >
                  Previous
                </button>

                <span className="text-xs text-[#77716A]">
                  Page {data.page} of {Math.max(data.total_pages, 1)}
                </span>

                <button
                  disabled={page >= data.total_pages}
                  onClick={() => setPage((value) => value + 1)}
                  className="rounded-lg border border-[#E7E2DA] bg-[#FFFFFF] px-3 py-1.5 text-xs font-medium text-[#292929] hover:bg-[#F3EFE8] disabled:cursor-not-allowed disabled:opacity-40 transition-colors"
                >
                  Next
                </button>
              </div>
            </div>
          </>
        ) : (
          <div className="p-10 text-center">
            <p className="font-semibold text-[#292929]">
              No leads found
            </p>
            <p className="mt-1 text-sm text-[#77716A]">
              Try changing your search or filters.
            </p>
          </div>
        )}
      </section>

      {detailLoading && (
        <div className="fixed bottom-5 right-5 rounded-lg bg-[#292929] px-4 py-3 text-sm text-white shadow-lg">
          Loading lead details…
        </div>
      )}

      {selectedLead && (
        <LeadDetails
          lead={selectedLead}
          onClose={() => setSelectedLead(null)}
        />
      )}
    </div>
  );
}
