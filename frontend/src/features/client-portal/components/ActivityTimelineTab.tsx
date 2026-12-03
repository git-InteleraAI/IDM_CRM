import React, { useEffect, useState, useCallback, useMemo, useRef } from "react";
import type { LeadActivityGroup } from "../types/clientPortal.types.ts";
import { clientPortalService } from "../services/clientPortal.service.ts";
import {
  filterAndSortLeadGroups,
  getActivityBadgeStyle,
  isRedundantFollowUpSummary,
} from "../utils/activityFormatter.ts";
import { LeadStatusBadge } from "./ui/StatusBadge.tsx";

export const ActivityTimelineTab: React.FC = () => {
  const [leadGroups, setLeadGroups] = useState<LeadActivityGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Search & Filter State
  const [searchQuery, setSearchQuery] = useState("");
  const [workflowStatus, setWorkflowStatus] = useState("all");
  const [activityType, setActivityType] = useState("all");
  const [reminderStatus, setReminderStatus] = useState("all");
  const [sortBy, setSortBy] = useState<"newest" | "oldest" | "name_asc" | "followups_desc">("newest");

  // Expanded/Collapsed set of lead IDs
  const [expandedLeadIds, setExpandedLeadIds] = useState<Set<string>>(new Set());
  const hasInitializedExpanded = useRef(false);

  const fetchActivityGroups = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const groups = await clientPortalService.getClientLeadActivityGroups(100);
      setLeadGroups(groups);
      // Expand the first 5 leads by default only on initial load
      if (!hasInitializedExpanded.current) {
        hasInitializedExpanded.current = true;
        const initialExpanded = new Set(groups.slice(0, 5).map((g) => g.lead_id));
        setExpandedLeadIds(initialExpanded);
      }
    } catch (err) {
      console.error("Failed to load client activity history:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load lead activity history. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const timer = setTimeout(() => {
      if (isMounted) {
        void fetchActivityGroups();
      }
    }, 0);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [fetchActivityGroups]);

  // Filter and sort lead groups dynamically
  const filteredGroups = useMemo(() => {
    return filterAndSortLeadGroups(leadGroups, {
      searchQuery,
      workflowStatus,
      activityType,
      reminderStatus,
      sortBy,
    });
  }, [leadGroups, searchQuery, workflowStatus, activityType, reminderStatus, sortBy]);

  const toggleLeadExpand = (leadId: string) => {
    setExpandedLeadIds((prev) => {
      const next = new Set(prev);
      if (next.has(leadId)) {
        next.delete(leadId);
      } else {
        next.add(leadId);
      }
      return next;
    });
  };

  const expandAll = () => {
    setExpandedLeadIds(new Set(filteredGroups.map((g) => g.lead_id)));
  };

  const collapseAll = () => {
    setExpandedLeadIds(new Set());
  };

  const resetFilters = () => {
    setSearchQuery("");
    setWorkflowStatus("all");
    setActivityType("all");
    setReminderStatus("all");
    setSortBy("newest");
  };

  const allExpanded = filteredGroups.length > 0 && filteredGroups.every((g) => expandedLeadIds.has(g.lead_id));

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      {/* Header with Title and Global Actions */}
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 p-4 sm:p-5">
        <div>
          <div className="flex items-center gap-2">
            <h3 className="text-base font-bold text-slate-900">
              Lead Activity History
            </h3>
            <span className="rounded-full bg-slate-100 px-2.5 py-0.5 text-2xs font-bold text-slate-600">
              {filteredGroups.length} {filteredGroups.length === 1 ? "Lead" : "Leads"}
            </span>
          </div>
          <p className="text-2xs text-slate-500 mt-0.5">
            Dynamic lead-wise activity timeline. Follow-ups, call updates, and reminders grouped by lead.
          </p>
        </div>

        <div className="flex items-center gap-2 self-start sm:self-center">
          <button
            type="button"
            onClick={allExpanded ? collapseAll : expandAll}
            disabled={loading || filteredGroups.length === 0}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
          >
            <svg
              className={`h-3.5 w-3.5 text-slate-500 transition-transform ${allExpanded ? "rotate-180" : ""}`}
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
            </svg>
            {allExpanded ? "Collapse All" : "Expand All"}
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => void fetchActivityGroups()}
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
          >
            <svg
              className={`h-3.5 w-3.5 text-slate-500 ${loading ? "animate-spin" : ""}`}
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
            Refresh
          </button>
        </div>
      </div>

      {/* Search & Filter Toolbar */}
      <div className="border-b border-slate-100 bg-slate-50/60 p-4 sm:p-5">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          {/* Search by Lead Name or Phone */}
          <div className="lg:col-span-2 relative">
            <label htmlFor="activity-search" className="sr-only">
              Search by lead name or phone
            </label>
            <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-slate-400">
              <svg className="h-4 w-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M21 21l-6-6m2-5a7 7 0 11-14 0 7 7 0 0114 0z" />
              </svg>
            </div>
            <input
              id="activity-search"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search by lead name or phone..."
              className="w-full rounded-xl border border-slate-200 bg-white pl-9 pr-8 py-2 text-xs text-slate-800 placeholder:text-slate-400 shadow-2xs outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="absolute inset-y-0 right-0 flex items-center pr-2.5 text-slate-400 hover:text-slate-600"
              >
                <svg className="h-3.5 w-3.5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" />
                </svg>
              </button>
            )}
          </div>

          {/* Workflow Status Filter */}
          <div>
            <label htmlFor="filter-workflow-status" className="sr-only">
              Workflow Status
            </label>
            <select
              id="filter-workflow-status"
              value={workflowStatus}
              onChange={(e) => setWorkflowStatus(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-2xs outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100 cursor-pointer"
            >
              <option value="all">All Workflow Statuses</option>
              <option value="pending">Pending</option>
              <option value="followed_up">Followed Up</option>
              <option value="completed">Completed</option>
            </select>
          </div>

          {/* Activity Type Filter */}
          <div>
            <label htmlFor="filter-activity-type" className="sr-only">
              Activity Type
            </label>
            <select
              id="filter-activity-type"
              value={activityType}
              onChange={(e) => setActivityType(e.target.value)}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-2xs outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100 cursor-pointer"
            >
              <option value="all">All Activity Types</option>
              <option value="call_follow_up">Call follow-up</option>
              <option value="call_logged">Call date update</option>
              <option value="status_change">Status update</option>
              <option value="client_update">Lead info update</option>
            </select>
          </div>

          {/* Sort By Dropdown */}
          <div>
            <label htmlFor="sort-lead-activity" className="sr-only">
              Sort by
            </label>
            <select
              id="sort-lead-activity"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as "newest" | "oldest" | "name_asc" | "followups_desc")}
              className="w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs text-slate-700 shadow-2xs outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100 cursor-pointer"
            >
              <option value="newest">Newest Activity First</option>
              <option value="oldest">Oldest Activity First</option>
              <option value="name_asc">Lead Name (A–Z)</option>
              <option value="followups_desc">Most Follow-ups First</option>
            </select>
          </div>
        </div>

        {/* Secondary Filter Row: Reminder Status & Reset */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200/50">
          <div className="flex items-center gap-1.5 flex-wrap">
            <span className="text-2xs font-semibold text-slate-500 uppercase tracking-wider mr-1">
              Reminders:
            </span>
            {[
              { id: "all", label: "All" },
              { id: "has_reminders", label: "Has Reminders" },
              { id: "pending_reminders", label: "Pending" },
              { id: "completed_reminders", label: "Completed" },
              { id: "no_reminders", label: "None" },
            ].map((rFilter) => (
              <button
                key={rFilter.id}
                type="button"
                onClick={() => setReminderStatus(rFilter.id)}
                className={`rounded-lg px-2.5 py-1 text-2xs font-semibold transition cursor-pointer ${
                  reminderStatus === rFilter.id
                    ? "bg-red-600 text-white shadow-xs"
                    : "bg-white text-slate-600 border border-slate-200 hover:bg-slate-100/80"
                }`}
              >
                {rFilter.label}
              </button>
            ))}
          </div>

          {(searchQuery || workflowStatus !== "all" || activityType !== "all" || reminderStatus !== "all" || sortBy !== "newest") && (
            <button
              type="button"
              onClick={resetFilters}
              className="text-2xs font-semibold text-red-600 hover:text-red-700 transition cursor-pointer underline underline-offset-2"
            >
              Reset all filters
            </button>
          )}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="p-4 sm:p-6">
        {loading ? (
          <div className="py-20 text-center text-slate-400">
            <div className="flex flex-col items-center justify-center gap-3">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-red-500 border-t-transparent" />
              <span className="text-xs font-medium text-slate-600">
                Loading lead activity history...
              </span>
            </div>
          </div>
        ) : error ? (
          <div className="py-16 text-center">
            <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-red-50 text-red-500 border border-red-100">
                <svg className="h-5 w-5" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                  />
                </svg>
              </div>
              <p className="text-xs font-semibold text-slate-900">
                Failed to load activity history
              </p>
              <p className="text-2xs text-slate-500">{error}</p>
              <button
                type="button"
                onClick={() => void fetchActivityGroups()}
                className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
              >
                Retry
              </button>
            </div>
          </div>
        ) : filteredGroups.length === 0 ? (
          <div className="py-20 text-center text-slate-500">
            <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                  />
                </svg>
              </div>
              <p className="text-sm font-semibold text-slate-900">
                {leadGroups.length === 0 ? "No activity recorded yet" : "No leads match current filters"}
              </p>
              <p className="text-xs text-slate-400">
                {leadGroups.length === 0
                  ? "As calls are logged and reminders scheduled, each lead's full history will appear here dynamically."
                  : "Try clearing search queries or adjusting filter dropdowns."}
              </p>
              {leadGroups.length > 0 && (
                <button
                  type="button"
                  onClick={resetFilters}
                  className="mt-2 inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
                >
                  Clear all filters
                </button>
              )}
            </div>
          </div>
        ) : (
          /* Dynamic Lead-Wise Grouped Activity Cards */
          <div className="space-y-4 sm:space-y-5">
            {filteredGroups.map((group) => {
              const isExpanded = expandedLeadIds.has(group.lead_id);

              return (
                <div
                  key={group.lead_id}
                  className="rounded-2xl border border-slate-200 bg-white shadow-xs transition hover:border-slate-300 overflow-hidden"
                >
                  {/* Lead Card Header: Lead Info displayed ONCE */}
                  <div
                    onClick={() => toggleLeadExpand(group.lead_id)}
                    className="flex flex-col gap-3 p-4 sm:p-5 bg-white cursor-pointer select-none hover:bg-slate-50/50 transition-colors"
                  >
                    {/* Top Row: Lead Name, Phone, and Expand Toggle */}
                    <div className="flex items-start sm:items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5 flex-wrap">
                        <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-red-100 text-red-700 font-bold text-xs shrink-0">
                          {group.lead_name === "Name unavailable" ? "?" : group.lead_name.charAt(0).toUpperCase()}
                        </div>
                        <div>
                          <div className="flex items-center gap-2 flex-wrap">
                            <h4
                              className={`text-sm ${
                                group.lead_name === "Name unavailable"
                                  ? "font-semibold italic text-slate-500"
                                  : "font-bold text-slate-900"
                              }`}
                            >
                              {group.lead_name}
                            </h4>
                            {group.phone_number ? (
                              <span className="text-2xs font-medium text-slate-600 bg-slate-100 px-2 py-0.5 rounded-md">
                                {group.phone_number}
                              </span>
                            ) : (
                              <span className="text-2xs font-medium text-slate-400 bg-slate-50 border border-slate-200/60 px-2 py-0.5 rounded-md italic">
                                Phone not available
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        {/* Latest Activity Date */}
                        {group.latest_activity_date_ist && group.latest_activity_date_ist !== "—" && (
                          <div className="hidden sm:flex items-center gap-1 text-2xs font-medium text-slate-500 mr-1">
                            <svg className="h-3 w-3 text-slate-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                            </svg>
                            <span>Latest: <strong>{group.latest_activity_date_ist}</strong></span>
                          </div>
                        )}

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleLeadExpand(group.lead_id);
                          }}
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 hover:bg-slate-100 hover:text-slate-700 transition"
                          aria-label={isExpanded ? "Collapse lead history" : "Expand lead history"}
                        >
                          <svg
                            className={`h-4 w-4 transition-transform ${isExpanded ? "rotate-180" : ""}`}
                            fill="none"
                            viewBox="0 0 24 24"
                            stroke="currentColor"
                          >
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
                          </svg>
                        </button>
                      </div>
                    </div>

                    {/* Secondary Row: Lead Metrics Badges (Only display fields with actual values) */}
                    <div className="flex flex-wrap items-center gap-2 pt-1 border-t border-slate-100 text-2xs">
                      {/* Lead Creation Date */}
                      {group.lead_created_at_formatted && (
                        <div className="inline-flex items-center gap-1 text-slate-600 bg-slate-50 border border-slate-200/60 px-2 py-0.5 rounded-md">
                          <span className="text-slate-400 font-normal">Created:</span>
                          <strong>{group.lead_created_at_formatted}</strong>
                        </div>
                      )}

                      {/* Call Done Date */}
                      {group.call_done_date_formatted && (
                        <div className="inline-flex items-center gap-1 text-amber-800 bg-amber-50 border border-amber-200/60 px-2 py-0.5 rounded-md">
                          <svg className="h-3 w-3 text-amber-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z" />
                          </svg>
                          <span className="text-amber-700 font-normal">Call Date:</span>
                          <strong>{group.call_done_date_formatted}</strong>
                        </div>
                      )}

                      {/* Current Workflow Status */}
                      {group.workflow_status_label && (
                        <LeadStatusBadge
                          kind="workflow"
                          value={group.workflow_status || group.workflow_status_label}
                          label={group.workflow_status_label}
                          prefix="Status:"
                        />
                      )}

                      {/* Latest Response */}
                      {group.latest_response_label && (
                        <LeadStatusBadge
                          kind="response"
                          value={group.latest_response || group.latest_response_label}
                          label={group.latest_response_label}
                          prefix="Response:"
                        />
                      )}

                      {/* Total Follow-up Count */}
                      <div className="inline-flex items-center gap-1 text-emerald-800 bg-emerald-50 border border-emerald-200/60 px-2 py-0.5 rounded-md">
                        <span className="text-emerald-600 font-normal">Follow-ups:</span>
                        <strong>{group.follow_up_count}</strong>
                      </div>

                      {/* Reminders Count Badge */}
                      {group.has_reminders && (
                        <div className="inline-flex items-center gap-1 text-rose-800 bg-rose-50 border border-rose-200/60 px-2 py-0.5 rounded-md">
                          <svg className="h-3 w-3 text-rose-600 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                          </svg>
                          <span>Reminders: <strong>{group.reminders.length}</strong></span>
                        </div>
                      )}
                    </div>
                  </div>

                  {/* Expanded Content: Follow-up History & Reminders */}
                  {isExpanded && (
                    <div className="border-t border-slate-100 bg-slate-50/40 p-4 sm:p-5 space-y-6">
                      {/* 1. Follow-up History Section */}
                      <div>
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700">
                              Follow-up History
                            </h5>
                            <span className="rounded-full bg-slate-200 px-2 py-0.2 text-2xs font-semibold text-slate-700">
                              {group.activities.length}
                            </span>
                          </div>
                          <span className="text-2xs text-slate-400 font-medium">
                            Sorted newest first
                          </span>
                        </div>

                        {group.activities.length === 0 ? (
                          <div className="rounded-xl border border-dashed border-slate-200 bg-white p-4 text-center text-xs text-slate-400">
                            No follow-ups recorded yet for this lead.
                          </div>
                        ) : (
                          <div className="relative pl-6 sm:pl-8 before:absolute before:left-2.5 sm:before:left-3 before:top-2 before:bottom-2 before:w-0.5 before:bg-slate-200 space-y-4">
                            {group.activities.map((followUp) => {
                              const badge = getActivityBadgeStyle(followUp.activity_type);

                              return (
                                <div key={followUp.id} className="relative group">
                                  {/* Timeline node */}
                                  <div
                                    className="absolute -left-6 sm:-left-8 top-2.5 flex h-5 w-5 sm:h-6 sm:w-6 items-center justify-center rounded-full border-2 border-white bg-white shadow-2xs"
                                    aria-hidden="true"
                                  >
                                    <span className={`h-2.5 w-2.5 rounded-full ${badge.dot}`} />
                                  </div>

                                  {/* Follow-up card */}
                                  <div className="rounded-xl border border-slate-200/90 bg-white p-3 sm:p-4 shadow-2xs">
                                    <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-1.5 border-b border-slate-100 pb-2">
                                      <div className="flex items-center gap-2 flex-wrap">
                                        <span className="rounded-md bg-slate-900 px-2 py-0.5 text-2xs font-bold text-white uppercase tracking-wider">
                                          Follow-up {followUp.sequence_number}
                                        </span>
                                        <span
                                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-2xs font-semibold ${badge.bg} ${badge.text} ${badge.border}`}
                                        >
                                          {followUp.activity_title}
                                        </span>
                                      </div>

                                      <div className="flex items-center gap-1 text-2xs font-medium text-slate-500">
                                        <svg className="h-3 w-3 text-slate-400 shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                                        </svg>
                                        <span>{followUp.created_at_ist}</span>
                                      </div>
                                    </div>

                                    {/* Follow-up Summary: only render if meaningful and not redundant with structured badges */}
                                    {!isRedundantFollowUpSummary(followUp) && followUp.summary && (
                                      <p className="mt-2 text-xs font-medium text-slate-800 leading-relaxed">
                                        {followUp.summary}
                                      </p>
                                    )}

                                    {/* Structured attributes: Call Date, Response, Status */}
                                    {(followUp.call_done_date_formatted || followUp.response || followUp.workflow_status) && (
                                      <div className="mt-2.5 flex flex-wrap items-center gap-2 pt-2 border-t border-slate-50 text-2xs">
                                        {followUp.call_done_date_formatted && (
                                          <span className="inline-flex items-center gap-1 rounded-md bg-amber-50 px-2 py-0.5 font-medium text-amber-800 border border-amber-200/60">
                                            <span>Call Date: <strong>{followUp.call_done_date_formatted}</strong></span>
                                          </span>
                                        )}
                                        {followUp.response && (
                                          <LeadStatusBadge
                                            kind="response"
                                            value={followUp.response}
                                            label={followUp.response}
                                            prefix="Response:"
                                          />
                                        )}
                                        {followUp.workflow_status && (
                                          <LeadStatusBadge
                                            kind="workflow"
                                            value={followUp.workflow_status}
                                            label={followUp.workflow_status}
                                            prefix="Status:"
                                          />
                                        )}
                                      </div>
                                    )}

                                    {/* Comments / Notes */}
                                    {followUp.comments && (
                                      <div className="mt-2.5 rounded-lg bg-slate-50 p-2.5 text-2xs text-slate-700 border border-slate-100">
                                        <div className="flex items-center gap-1 font-semibold text-slate-500 mb-0.5">
                                          <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M8 10h.01M12 10h.01M16 10h.01M9 16H5a2 2 0 01-2-2V6a2 2 0 012-2h14a2 2 0 012 2v8a2 2 0 01-2 2h-5l-5 5v-5z" />
                                          </svg>
                                          <span>Note</span>
                                        </div>
                                        <p className="whitespace-pre-wrap leading-relaxed italic">{followUp.comments}</p>
                                      </div>
                                    )}
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>

                      {/* 2. Reminders Section */}
                      <div className="border-t border-slate-200/70 pt-4">
                        <div className="flex items-center justify-between mb-3">
                          <div className="flex items-center gap-2">
                            <h5 className="text-xs font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1.5">
                              <svg className="h-3.5 w-3.5 text-rose-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9" />
                              </svg>
                              Scheduled Reminders
                            </h5>
                            <span className="rounded-full bg-slate-200 px-2 py-0.2 text-2xs font-semibold text-slate-700">
                              {group.reminders.length}
                            </span>
                          </div>
                        </div>

                        {group.reminders.length === 0 ? (
                          <div className="rounded-lg border border-slate-100 bg-slate-50/60 px-3 py-2 text-2xs text-slate-400 italic">
                            No reminders scheduled for this lead.
                          </div>
                        ) : (
                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                            {group.reminders.map((reminder) => {
                              const isCompleted = reminder.is_completed || reminder.status === "completed";
                              const isOverdue = !isCompleted && (reminder.is_overdue || reminder.status === "overdue");

                              return (
                                <div
                                  key={reminder.id}
                                  className={`rounded-xl border p-3 bg-white text-xs ${
                                    isCompleted
                                      ? "border-emerald-200 bg-emerald-50/20 text-slate-600"
                                      : isOverdue
                                      ? "border-rose-200 bg-rose-50/20 text-slate-800 shadow-2xs"
                                      : "border-slate-200 text-slate-800 shadow-2xs"
                                  }`}
                                >
                                  <div className="flex items-center justify-between gap-2 border-b border-slate-100 pb-1.5 mb-2">
                                    <span
                                      className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-2xs font-bold uppercase tracking-wider ${
                                        isCompleted
                                          ? "bg-emerald-100 text-emerald-800 border border-emerald-200/60"
                                          : isOverdue
                                          ? "bg-rose-100 text-rose-800 border border-rose-200/60"
                                          : "bg-amber-100 text-amber-800 border border-amber-200/60"
                                      }`}
                                    >
                                      {isCompleted && (
                                        <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M5 13l4 4L19 7" />
                                        </svg>
                                      )}
                                      {isOverdue ? "Overdue" : reminder.status_label || reminder.status}
                                    </span>

                                    <span className="text-2xs font-medium text-slate-500">
                                      {reminder.reminder_at_ist}
                                    </span>
                                  </div>

                                  <p className="text-2xs text-slate-700 leading-relaxed font-medium">
                                    {reminder.note || "No specific note provided for this reminder."}
                                  </p>
                                </div>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
