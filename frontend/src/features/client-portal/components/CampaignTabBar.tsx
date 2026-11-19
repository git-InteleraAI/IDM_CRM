import React from "react";
import type { ClientCampaign } from "../types/clientPortal.types";

interface CampaignTabBarProps {
  activeCampaigns: ClientCampaign[];
  completedCount: number;
  selectedCampaignId: string | null;
  onSelectCampaign: (campaignId: string) => void;
  isArchiveView: boolean;
  onToggleArchiveView: (showArchive: boolean) => void;
}

export const CampaignTabBar: React.FC<CampaignTabBarProps> = ({
  activeCampaigns,
  completedCount,
  selectedCampaignId,
  onSelectCampaign,
  isArchiveView,
  onToggleArchiveView,
}) => {
  return (
    <div className="border-b border-slate-200 bg-white">
      <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between gap-4 overflow-x-auto py-2 scrollbar-none">
          {/* Active Campaign Tabs */}
          <div className="flex items-center gap-2">
            {activeCampaigns.length === 0 ? (
              <span className="py-2.5 text-xs text-slate-400">
                No active campaigns found.
              </span>
            ) : (
              activeCampaigns.map((campaign) => {
                const isSelected =
                  !isArchiveView && selectedCampaignId === campaign.id;
                const newLeadsCount = campaign.lead_stats?.new_leads ?? 0;

                return (
                  <button
                    key={campaign.id}
                    type="button"
                    onClick={() => {
                      onToggleArchiveView(false);
                      onSelectCampaign(campaign.id);
                    }}
                    className={`group relative flex items-center gap-2.5 rounded-xl px-4 py-2.5 text-sm font-medium transition-all ${
                      isSelected
                        ? "bg-slate-900 text-white shadow-xs"
                        : "text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                    }`}
                  >
                    <span className="truncate max-w-[200px] sm:max-w-[260px]">
                      {campaign.name}
                    </span>

                    {/* Numeric Attention Badge */}
                    <span
                      title={`${newLeadsCount} new enquir${newLeadsCount === 1 ? "y" : "ies"}`}
                      className={`inline-flex items-center justify-center rounded-full px-2 py-0.5 text-xs font-semibold tabular-nums transition-colors ${
                        newLeadsCount > 0
                          ? isSelected
                            ? "bg-red-500 text-white ring-2 ring-white/20"
                            : "bg-red-100 text-red-700 group-hover:bg-red-200"
                          : isSelected
                          ? "bg-slate-800 text-slate-300"
                          : "bg-slate-100 text-slate-500"
                      }`}
                    >
                      {newLeadsCount}
                    </span>
                  </button>
                );
              })
            )}
          </div>

          {/* Archived Campaigns Tab at the end */}
          <div className="flex shrink-0 items-center pl-2">
            <button
              type="button"
              onClick={() => onToggleArchiveView(true)}
              className={`flex items-center gap-2 rounded-xl px-3.5 py-2 text-xs font-semibold transition-all ${
                isArchiveView
                  ? "bg-slate-800 text-white shadow-xs"
                  : "border border-slate-200 text-slate-600 hover:bg-slate-50 hover:text-slate-900"
              }`}
            >
              <svg
                className="h-3.5 w-3.5"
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
              <span>Archived</span>
              <span
                className={`rounded-full px-1.5 py-0.2 text-2xs font-bold tabular-nums ${
                  isArchiveView
                    ? "bg-slate-700 text-white"
                    : "bg-slate-100 text-slate-600"
                }`}
              >
                {completedCount}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

