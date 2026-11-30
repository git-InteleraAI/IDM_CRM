import React, { useEffect, useState } from "react";
import type {
  ClientLead,
  LeadActivity,
  LeadResponseValue,
  WorkflowStatus,
} from "../types/clientPortal.types";
import { LEAD_RESPONSE_OPTIONS } from "../types/clientPortal.types";
import { clientPortalService } from "../services/clientPortal.service";
import {
  getTodayDateStringIST,
  isValidCallDoneDate,
} from "../utils/clientDashboard.utils";
import { formatActivityItem } from "../utils/activityFormatter.ts";

interface LeadActivityModalProps {
  lead: ClientLead;
  isOpen: boolean;
  onClose: () => void;
  onLeadUpdated: () => void;
  onOpenReminder: (lead: ClientLead) => void;
}

export const LeadActivityModal: React.FC<LeadActivityModalProps> = ({
  lead,
  isOpen,
  onClose,
  onLeadUpdated,
  onOpenReminder,
}) => {
  const [callDoneDate, setCallDoneDate] = useState<string>(
    lead.call_done_date || ""
  );
  const [response, setResponse] = useState<LeadResponseValue | "">(
    lead.response || ""
  );
  const [workflowStatus, setWorkflowStatus] = useState<WorkflowStatus>(
    lead.workflow_status || "pending"
  );
  const [comments, setComments] = useState<string>(lead.comments || "");

  const [activities, setActivities] = useState<LeadActivity[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Sync state whenever selected lead changes
  useEffect(() => {
    let isMounted = true;
    const timer = setTimeout(() => {
      if (!isMounted) return;
      setCallDoneDate(lead.call_done_date || "");
      setResponse(lead.response || "");
      setWorkflowStatus(lead.workflow_status || "pending");
      setComments(lead.comments || "");
      setErrorMessage(null);

      if (isOpen) {
        setLoadingHistory(true);
        clientPortalService
          .getLeadDetails(lead.id)
          .then((data) => {
            if (isMounted) {
              setActivities(data.activities || []);
            }
          })
          .catch(() => {
            // Non-blocking history retrieval failure
          })
          .finally(() => {
            if (isMounted) setLoadingHistory(false);
          });
      }
    }, 0);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [lead, isOpen]);

  if (!isOpen) return null;

  const todayIST = getTodayDateStringIST();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (callDoneDate && !isValidCallDoneDate(callDoneDate)) {
      setErrorMessage("Call Done Date cannot be earlier than today.");
      return;
    }

    setSubmitting(true);

    try {
      await clientPortalService.updateLead(lead.id, {
        call_done_date: callDoneDate ? callDoneDate : null,
        response: response ? (response as LeadResponseValue) : null,
        workflow_status: workflowStatus,
        comments: comments.trim() ? comments.trim() : null,
        activity_type: "call_follow_up",
      });

      try {
        const refreshedData = await clientPortalService.getLeadDetails(lead.id);
        setActivities(refreshedData.activities || []);
      } catch {
        // Non-blocking history refresh
      }

      onLeadUpdated();
      onClose();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to update lead activity.";
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const formatDate = (isoString?: string | null) => {
    if (!isoString) return "N/A";
    try {
      return new Date(isoString).toLocaleString(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      });
    } catch {
      return isoString;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs overflow-y-auto"
      role="dialog"
      aria-modal="true"
    >
      <div className="relative my-8 w-full max-w-2xl rounded-2xl bg-white shadow-2xl border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4.5">
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-lg font-bold text-slate-900">
                {lead.full_name || "Lead Details"}
              </h2>
              {lead.reviewed_at === null && (
                <span className="rounded-full bg-red-100 px-2 py-0.5 text-2xs font-bold uppercase tracking-wider text-red-700">
                  New Lead
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-slate-500">
              Update follow-up response, call date, and client notes
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => onOpenReminder(lead)}
              className="flex items-center gap-1.5 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100"
            >
              <svg className="h-3.5 w-3.5 text-amber-500" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
              </svg>
              <span>Follow-ups</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              aria-label="Close"
            >
              &times;
            </button>
          </div>
        </div>

        {/* Lead Source Summary Card */}
        <div className="bg-slate-50/70 border-b border-slate-100 px-6 py-3.5 text-xs">
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div>
              <span className="block text-slate-400 font-medium">Phone</span>
              {lead.phone_number ? (
                <a
                  href={`tel:${lead.phone_number}`}
                  className="font-semibold text-blue-600 hover:underline"
                >
                  {lead.phone_number}
                </a>
              ) : (
                <span className="text-slate-500">--</span>
              )}
            </div>
            <div>
              <span className="block text-slate-400 font-medium">Email</span>
              {lead.email ? (
                <a
                  href={`mailto:${lead.email}`}
                  className="truncate block font-semibold text-slate-800 hover:underline"
                  title={lead.email}
                >
                  {lead.email}
                </a>
              ) : (
                <span className="text-slate-500">--</span>
              )}
            </div>
            <div>
              <span className="block text-slate-400 font-medium">Area</span>
              <span className="font-semibold text-slate-800">
                {lead.area || "--"}
              </span>
            </div>
            <div>
              <span className="block text-slate-400 font-medium">Source Date</span>
              <span className="font-medium text-slate-700">
                {formatDate(lead.created_time)}
              </span>
            </div>
          </div>
        </div>

        {/* Update Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            {/* Call Done Date */}
            <div>
              <label
                htmlFor="call-done-date"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-700"
              >
                Call Done Date
              </label>
              <input
                id="call-done-date"
                type="date"
                min={todayIST}
                value={callDoneDate}
                onChange={(e) => setCallDoneDate(e.target.value)}
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
              />
            </div>

            {/* Lead Response */}
            <div>
              <label
                htmlFor="lead-response"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-700"
              >
                Lead Response
              </label>
              <select
                id="lead-response"
                value={response}
                onChange={(e) =>
                  setResponse(e.target.value as LeadResponseValue | "")
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
              >
                <option value="">-- Select Response --</option>
                {LEAD_RESPONSE_OPTIONS.map((opt) => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label}
                  </option>
                ))}
              </select>
            </div>

            {/* Workflow Status */}
            <div>
              <label
                htmlFor="workflow-status"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-700"
              >
                Workflow Status
              </label>
              <select
                id="workflow-status"
                value={workflowStatus}
                onChange={(e) =>
                  setWorkflowStatus(e.target.value as WorkflowStatus)
                }
                className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
              >
                <option value="pending">Pending</option>
                <option value="followed_up">Followed Up</option>
                <option value="completed">Completed</option>
              </select>
            </div>
          </div>

          {/* Comments */}
          <div>
            <label
              htmlFor="lead-comments"
              className="mb-1 block text-xs font-semibold uppercase tracking-wider text-slate-700"
            >
              Client Comments & Notes
            </label>
            <textarea
              id="lead-comments"
              rows={3}
              value={comments}
              onChange={(e) => setComments(e.target.value)}
              placeholder="Record details of conversation, requirements, or next steps..."
              className="w-full rounded-xl border border-slate-300 bg-white p-3 text-sm text-slate-800 placeholder:text-slate-400 outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
            />
          </div>

          {errorMessage && (
            <div className="rounded-xl bg-red-50 p-3 text-xs text-red-700 border border-red-200">
              {errorMessage}
            </div>
          )}

          {/* Activity History Log */}
          <div className="border-t border-slate-100 pt-3">
            <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
              Activity History
            </h3>
            {loadingHistory ? (
              <p className="text-xs text-slate-400 italic">Loading activity trail...</p>
            ) : activities.length === 0 ? (
              <p className="text-xs text-slate-400 italic">No prior updates recorded for this lead.</p>
            ) : (
              <div className="max-h-40 overflow-y-auto space-y-2 pr-1">
                {activities.map((act) => {
                  const formatted = formatActivityItem({
                    ...act,
                    lead_name: lead.full_name,
                  });
                  return (
                    <div
                      key={act.id}
                      className="rounded-lg bg-slate-50 p-2.5 text-2xs text-slate-600 border border-slate-100"
                    >
                      <div className="flex items-center justify-between pb-1 mb-1 border-b border-slate-200/60 font-semibold text-slate-700">
                        <span className="capitalize">{formatted.title}</span>
                        <span className="text-slate-400 font-normal">{formatted.createdAtIst}</span>
                      </div>
                      <div className="text-slate-700 font-medium">{formatted.summary}</div>
                      {formatted.comments && (
                        <div className="mt-1 text-slate-600 italic bg-white p-1.5 rounded border border-slate-100">
                          {formatted.comments}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Actions */}
          <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-gradient-to-r from-red-600 to-rose-600 px-5 py-2.5 text-xs font-semibold text-white shadow-md hover:from-red-700 hover:to-rose-700 disabled:opacity-50"
            >
              {submitting ? "Saving Changes..." : "Save Activity"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
