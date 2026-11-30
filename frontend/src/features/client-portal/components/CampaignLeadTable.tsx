import React, { useState } from "react";
import type {
  ClientLead,
  UpdateLeadInput,
  WorkflowStatus,
} from "../types/clientPortal.types.ts";
import {
  getTodayDateStringIST,
  isValidCallDoneDate,
  resolveLeadEmptyState,
} from "../utils/clientDashboard.utils.ts";

interface CampaignLeadTableProps {
  leads: ClientLead[];
  loading: boolean;
  search: string;
  onSearchChange: (val: string) => void;
  workflowFilter: string;
  onWorkflowFilterChange: (val: string) => void;
  page: number;
  totalPages: number;
  totalLeads: number;
  onPageChange: (newPage: number) => void;
  onOpenActivity?: (lead: ClientLead) => void;
  onOpenReminder: (lead: ClientLead) => void;
  onUpdateLead?: (leadId: string, updates: UpdateLeadInput) => Promise<void>;
  isArchiveView?: boolean;
  error?: string | null;
  onRetry?: () => void;
}

export const CampaignLeadTable: React.FC<CampaignLeadTableProps> = ({
  leads,
  loading,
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
  onUpdateLead,
  isArchiveView = false,
  error = null,
  onRetry,
}) => {
  const [updatingLeadId, setUpdatingLeadId] = useState<string | null>(null);
  const [editingCommentLead, setEditingCommentLead] = useState<ClientLead | null>(null);
  const [commentDraft, setCommentDraft] = useState("");
  const [savingComment, setSavingComment] = useState(false);
  const [dateError, setDateError] = useState<{ leadId: string; message: string } | null>(null);

  const todayIST = getTodayDateStringIST();

  const formatLeadDate = (isoString?: string | null) => {
    if (!isoString) return "--";
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString("en-US", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    } catch {
      return isoString;
    }
  };

  const getStatusBadgeStyle = (status: WorkflowStatus) => {
    switch (status) {
      case "completed":
        return "bg-emerald-50 text-emerald-800 border-emerald-200";
      case "followed_up":
        return "bg-blue-50 text-blue-800 border-blue-200";
      case "pending":
      default:
        return "bg-amber-50 text-amber-800 border-amber-200";
    }
  };

  const handleStatusChange = async (leadId: string, newStatus: WorkflowStatus) => {
    if (!onUpdateLead || isArchiveView) return;
    try {
      setUpdatingLeadId(leadId);
      await onUpdateLead(leadId, { workflow_status: newStatus });
    } catch (err) {
      console.error("Failed to update workflow status:", err);
    } finally {
      setUpdatingLeadId(null);
    }
  };

  const handleCallDateChange = async (leadId: string, newDate: string) => {
    if (!onUpdateLead || isArchiveView) return;
    if (newDate && !isValidCallDoneDate(newDate)) {
      setDateError({
        leadId,
        message: "Call Done Date cannot be earlier than today.",
      });
      return;
    }
    setDateError(null);
    try {
      setUpdatingLeadId(leadId);
      await onUpdateLead(leadId, { call_done_date: newDate || null });
    } catch (err) {
      console.error("Failed to update call done date:", err);
      setDateError({
        leadId,
        message:
          err instanceof Error ? err.message : "Failed to update call done date.",
      });
    } finally {
      setUpdatingLeadId(null);
    }
  };

  const handleOpenCommentEditor = (lead: ClientLead) => {
    if (isArchiveView) return;
    setEditingCommentLead(lead);
    setCommentDraft(lead.comments || "");
  };

  const handleSaveComment = async () => {
    if (!editingCommentLead || !onUpdateLead) return;
    try {
      setSavingComment(true);
      await onUpdateLead(editingCommentLead.id, {
        comments: commentDraft.trim() || null,
      });
      setEditingCommentLead(null);
    } catch (err) {
      console.error("Failed to update comment:", err);
    } finally {
      setSavingComment(false);
    }
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs">
      {/* Controls: Search and Workflow Filter */}
      <div className="flex flex-col gap-3.5 border-b border-slate-100 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        {/* Search */}
        <div className="relative w-full sm:max-w-xs">
          <input
            type="text"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search name, phone, area..."
            className="w-full rounded-xl border border-slate-300 bg-white py-2 pl-9 pr-3 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
          />
          <svg
            className="absolute left-3 top-2.5 h-3.5 w-3.5 text-slate-400"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
            />
          </svg>
        </div>

        {/* Workflow Status Filter Buttons */}
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-2xs font-semibold uppercase tracking-wider text-slate-400 mr-1">
            Status:
          </span>
          {[
            { key: "all", label: "All" },
            { key: "pending", label: "Pending" },
            { key: "followed_up", label: "Followed Up" },
            { key: "completed", label: "Completed" },
          ].map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => onWorkflowFilterChange(item.key)}
              className={`rounded-lg px-2.5 py-1 text-xs font-medium transition-colors cursor-pointer ${
                workflowFilter === item.key
                  ? "bg-slate-900 text-white"
                  : "bg-slate-100 text-slate-600 hover:bg-slate-200"
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </div>

      {/* Exactly 8 Columns Table */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/80 text-2xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-3 px-4">Name</th>
              <th className="py-3 px-4">Ph Number</th>
              <th className="py-3 px-4">Area</th>
              <th className="py-3 px-4">Lead Date</th>
              <th className="py-3 px-4">Call Done Date</th>
              <th className="py-3 px-4">Status</th>
              <th className="py-3 px-4">Comment</th>
              <th className="py-3 px-4 text-center">Follow-up</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-slate-400">
                  <div className="flex flex-col items-center gap-2">
                    <div className="h-6 w-6 animate-spin rounded-full border-2 border-red-500 border-t-transparent" />
                    <span className="text-xs">Loading campaign leads...</span>
                  </div>
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan={8} className="py-12 text-center">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <div className="flex h-10 w-10 items-center justify-center rounded-full bg-red-100 text-red-600">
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
                          d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                        />
                      </svg>
                    </div>
                    <p className="text-xs font-semibold text-slate-900">
                      Failed to load campaign leads
                    </p>
                    <p className="text-2xs text-slate-500 max-w-sm">{error}</p>
                    {onRetry && (
                      <button
                        type="button"
                        onClick={onRetry}
                        className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
                      >
                        <svg
                          className="h-3.5 w-3.5 text-slate-500"
                          fill="none"
                          viewBox="0 0 24 24"
                          stroke="currentColor"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                            d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                          />
                        </svg>
                        Retry
                      </button>
                    )}
                  </div>
                </td>
              </tr>
            ) : leads.length === 0 ? (
              <tr>
                <td colSpan={8} className="py-12 text-center text-slate-500">
                  {resolveLeadEmptyState(search, workflowFilter) ===
                  "no_matching_search_or_filter" ? (
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <svg
                        className="h-7 w-7 text-slate-300"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={1.5}
                          d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z"
                        />
                      </svg>
                      <p className="text-xs font-semibold text-slate-700">
                        No leads matching your search/filter
                      </p>
                      <p className="text-2xs text-slate-400">
                        Try adjusting your keywords or clearing the workflow filter.
                      </p>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center justify-center gap-1.5">
                      <svg
                        className="h-7 w-7 text-slate-300"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={1.5}
                          d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                        />
                      </svg>
                      <p className="text-xs font-semibold text-slate-700">
                        No leads in this campaign yet
                      </p>
                      <p className="text-2xs text-slate-400">
                        Incoming leads will appear here automatically when received.
                      </p>
                    </div>
                  )}
                </td>
              </tr>
            ) : (
              leads.map((lead) => {
                const isUnreviewed = lead.reviewed_at === null;
                const isCurrentUpdating = updatingLeadId === lead.id;

                return (
                  <tr
                    key={lead.id}
                    className={`transition-colors hover:bg-slate-50/80 ${
                      isUnreviewed ? "bg-red-50/20" : ""
                    }`}
                  >
                    {/* 1. Name */}
                    <td className="py-3 px-4">
                      <div className="flex items-center gap-2">
                        {isUnreviewed && (
                          <span
                            title="New enquiry"
                            className="h-2 w-2 shrink-0 rounded-full bg-red-500 ring-2 ring-red-200"
                          />
                        )}
                        <span
                          className={`font-semibold text-slate-900 ${
                            onOpenActivity ? "cursor-pointer hover:text-red-600" : ""
                          }`}
                          onClick={() => onOpenActivity?.(lead)}
                          title={onOpenActivity ? "Click to view lead details" : undefined}
                        >
                          {lead.full_name || "Unknown Lead"}
                        </span>
                      </div>
                    </td>

                    {/* 2. Ph Number */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      {lead.phone_number ? (
                        <a
                          href={`tel:${lead.phone_number}`}
                          className="font-medium text-blue-600 hover:underline"
                        >
                          {lead.phone_number}
                        </a>
                      ) : (
                        <span className="text-slate-400 italic">--</span>
                      )}
                    </td>

                    {/* 3. Area */}
                    <td className="py-3 px-4 whitespace-nowrap text-slate-700">
                      {lead.area || <span className="text-slate-400 italic">--</span>}
                    </td>

                    {/* 4. Lead Date */}
                    <td className="py-3 px-4 whitespace-nowrap text-slate-600">
                      {formatLeadDate(lead.created_time || lead.created_at)}
                    </td>

                    {/* 5. Call Done Date (Editable) */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      {isArchiveView ? (
                        <span className="text-slate-700">
                          {lead.call_done_date || <span className="text-slate-400 italic">Not set</span>}
                        </span>
                      ) : (
                        <div className="flex flex-col gap-0.5">
                          <div className="inline-flex items-center gap-1">
                            <input
                              type="date"
                              min={todayIST}
                              value={lead.call_done_date || ""}
                              disabled={isCurrentUpdating}
                              onChange={(e) => handleCallDateChange(lead.id, e.target.value)}
                              className="rounded-lg border border-slate-200 bg-white px-2 py-1 text-2xs text-slate-800 shadow-2xs outline-none focus:border-red-500 focus:ring-1 focus:ring-red-100 disabled:opacity-50 cursor-pointer"
                            />
                            {lead.call_done_date && (
                              <button
                                type="button"
                                disabled={isCurrentUpdating}
                                onClick={() => handleCallDateChange(lead.id, "")}
                                title="Clear call date"
                                className="rounded p-0.5 text-slate-400 hover:text-slate-600 cursor-pointer disabled:opacity-40"
                              >
                                &times;
                              </button>
                            )}
                          </div>
                          {dateError?.leadId === lead.id && (
                            <span className="text-3xs text-rose-600 font-medium max-w-[140px] truncate">
                              {dateError.message}
                            </span>
                          )}
                        </div>
                      )}
                    </td>

                    {/* 6. Status (Editable Select with Distinct Colors) */}
                    <td className="py-3 px-4 whitespace-nowrap">
                      {isArchiveView ? (
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-2xs font-semibold capitalize ${getStatusBadgeStyle(
                            lead.workflow_status
                          )}`}
                        >
                          {lead.workflow_status?.replace("_", " ") || "Pending"}
                        </span>
                      ) : (
                        <select
                          value={lead.workflow_status || "pending"}
                          disabled={isCurrentUpdating}
                          onChange={(e) =>
                            handleStatusChange(lead.id, e.target.value as WorkflowStatus)
                          }
                          className={`rounded-lg border px-2.5 py-1 text-2xs font-semibold outline-none cursor-pointer shadow-2xs transition disabled:opacity-50 ${getStatusBadgeStyle(
                            lead.workflow_status
                          )}`}
                        >
                          <option value="pending" className="bg-white text-slate-800">
                            Pending
                          </option>
                          <option value="followed_up" className="bg-white text-slate-800">
                            Followed Up
                          </option>
                          <option value="completed" className="bg-white text-slate-800">
                            Completed
                          </option>
                        </select>
                      )}
                    </td>

                    {/* 7. Comment (Editable with popover / click trigger) */}
                    <td className="py-3 px-4 max-w-xs">
                      <div className="flex items-center gap-1.5">
                        <span
                          className="truncate text-slate-700"
                          title={lead.comments || undefined}
                        >
                          {lead.comments || <span className="text-slate-400 italic">--</span>}
                        </span>
                        {!isArchiveView && (
                          <button
                            type="button"
                            onClick={() => handleOpenCommentEditor(lead)}
                            title="Edit Comment"
                            className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 cursor-pointer shrink-0"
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
                                d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
                              />
                            </svg>
                          </button>
                        )}
                      </div>
                    </td>

                    {/* 8. Reminder (Trigger Modal) */}
                    <td className="py-3 px-4 text-center whitespace-nowrap">
                      <button
                        type="button"
                        onClick={() => onOpenReminder(lead)}
                        title="Schedule follow-up"
                        className="inline-flex items-center justify-center rounded-lg p-1.5 text-slate-400 hover:bg-amber-50 hover:text-amber-600 transition cursor-pointer"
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
                      </button>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination Footer */}
      <div className="flex items-center justify-between border-t border-slate-100 px-4 py-3 sm:px-6">
        <p className="text-2xs text-slate-500">
          Showing <span className="font-semibold">{leads.length}</span> of{" "}
          <span className="font-semibold">{totalLeads}</span> leads
        </p>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => onPageChange(page - 1)}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-2xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            &larr; Prev
          </button>
          <span className="text-2xs text-slate-500 font-medium">
            Page {page} of {Math.max(totalPages, 1)}
          </span>
          <button
            type="button"
            disabled={page >= totalPages}
            onClick={() => onPageChange(page + 1)}
            className="rounded-lg border border-slate-200 px-2.5 py-1 text-2xs font-medium text-slate-700 hover:bg-slate-50 disabled:cursor-not-allowed disabled:opacity-40 cursor-pointer"
          >
            Next &rarr;
          </button>
        </div>
      </div>

      {/* Inline Comment Edit Dialog */}
      {editingCommentLead && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-2xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-sm rounded-2xl bg-white p-5 shadow-2xl border border-slate-200">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h3 className="text-xs font-bold text-slate-900">
                Edit Comment for {editingCommentLead.full_name || "Lead"}
              </h3>
              <button
                type="button"
                onClick={() => setEditingCommentLead(null)}
                className="rounded-lg p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600 cursor-pointer"
              >
                &times;
              </button>
            </div>

            <div className="mt-3">
              <textarea
                rows={3}
                value={commentDraft}
                onChange={(e) => setCommentDraft(e.target.value)}
                placeholder="Enter follow-up note or call notes..."
                className="w-full rounded-xl border border-slate-200 p-2.5 text-xs text-slate-800 placeholder:text-slate-400 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
            </div>

            <div className="mt-4 flex items-center justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingCommentLead(null)}
                className="rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-slate-50 transition cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={savingComment}
                onClick={() => void handleSaveComment()}
                className="inline-flex items-center gap-1.5 rounded-xl bg-slate-900 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-slate-800 transition disabled:opacity-50 cursor-pointer"
              >
                {savingComment ? "Saving..." : "Save Comment"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
