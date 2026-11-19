import React from "react";
import type { ClientCampaign, ClientLead } from "../types/clientPortal.types";
import { CampaignLeadTable } from "./CampaignLeadTable";

interface ArchivedCampaignsViewProps {
  completedCampaigns: ClientCampaign[];
  selectedCampaign: ClientCampaign | null;
  onSelectCampaign: (campaign: ClientCampaign) => void;
  leads: ClientLead[];
  loadingLeads: boolean;
  leadsError?: string | null;
  onRetryLeads?: () => void;
  search: string;
  onSearchChange: (val: string) => void;
  workflowFilter: string;
  onWorkflowFilterChange: (val: string) => void;
  page: number;
  totalPages: number;
  totalLeads: number;
  onPageChange: (newPage: number) => void;
  onOpenActivity: (lead: ClientLead) => void;
  onOpenReminder: (lead: ClientLead) => void;
  onReturnToActive: () => void;
}

export const ArchivedCampaignsView: React.FC<ArchivedCampaignsViewProps> = ({
  completedCampaigns,
  selectedCampaign,
  onSelectCampaign,
  leads,
  loadingLeads,
  leadsError,
  onRetryLeads,
  search,
  onSearchChange,
  workflowFilter,
  onWorkflowFilterChange,
  page,
  totalPages,
  totalLeads,
  onPageChange,
  onOpenActivity,
  onOpenReminder,
  onReturnToActive,
}) => {
  return (
    <div className="space-y-6">
      {/* Archive Header Banner */}
      <div className="flex flex-col gap-3 rounded-2xl border border-slate-200 bg-slate-900 p-5 text-white sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="rounded-md bg-slate-800 px-2 py-0.5 text-2xs font-semibold uppercase tracking-wider text-slate-300">
              Historical Records
            </span>
            <h2 className="text-lg font-bold">Archived Campaigns</h2>
          </div>
          <p className="mt-1 text-xs text-slate-400">
            Review consolidated lead performance and records from completed marketing campaigns.
          </p>
        </div>

        <button
          type="button"
          onClick={onReturnToActive}
          className="flex items-center gap-2 self-start rounded-xl bg-white/10 px-3.5 py-2 text-xs font-semibold text-white hover:bg-white/20 transition sm:self-center"
        >
          &larr; Return to Active Campaigns
        </button>
      </div>

      {completedCampaigns.length === 0 ? (
        <div className="rounded-2xl border border-slate-200 bg-white p-12 text-center text-slate-500 shadow-xs">
          <p className="text-sm font-semibold">No archived campaigns</p>
          <p className="mt-1 text-xs text-slate-400">
            Completed campaigns will automatically appear here for historical reference.
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Archived Campaign Selector List */}
          <div>
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Select Completed Campaign ({completedCampaigns.length})
            </h3>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {completedCampaigns.map((camp) => {
                const isSelected = selectedCampaign?.id === camp.id;
                return (
                  <button
                    key={camp.id}
                    type="button"
                    onClick={() => onSelectCampaign(camp)}
                    className={`flex flex-col justify-between rounded-xl border p-4 text-left transition-all ${
                      isSelected
                        ? "border-slate-900 bg-slate-50 ring-2 ring-slate-900/10 shadow-xs"
                        : "border-slate-200 bg-white hover:border-slate-300 hover:shadow-2xs"
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between">
                        <span className="rounded-md bg-slate-200 px-1.5 py-0.2 text-2xs font-bold uppercase text-slate-700">
                          Completed
                        </span>
                        <span className="text-2xs text-slate-400">
                          {camp.created_at ? new Date(camp.created_at).toLocaleDateString() : ""}
                        </span>
                      </div>
                      <h4 className="mt-2 font-semibold text-slate-900 text-sm truncate">
                        {camp.name}
                      </h4>
                    </div>

                    <div className="mt-3 flex items-center gap-3 border-t border-slate-100 pt-2 text-2xs text-slate-500">
                      <span>Total Leads: <strong className="text-slate-700">{camp.lead_stats?.total_leads ?? 0}</strong></span>
                      <span>&bull;</span>
                      <span>Converted: <strong className="text-emerald-700">{camp.lead_stats?.completed ?? 0}</strong></span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Archived Leads Table */}
          {selectedCampaign && (
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                  Historical Leads for: <span className="text-slate-900">{selectedCampaign.name}</span>
                </h3>
              </div>

              <CampaignLeadTable
                leads={leads}
                loading={loadingLeads}
                error={leadsError}
                onRetry={onRetryLeads}
                search={search}
                onSearchChange={onSearchChange}
                workflowFilter={workflowFilter}
                onWorkflowFilterChange={onWorkflowFilterChange}
                page={page}
                totalPages={totalPages}
                totalLeads={totalLeads}
                onPageChange={onPageChange}
                onOpenActivity={onOpenActivity}
                onOpenReminder={onOpenReminder}
                isArchiveView={true}
              />
            </div>
          )}
        </div>
      )}
    </div>
  );
};
