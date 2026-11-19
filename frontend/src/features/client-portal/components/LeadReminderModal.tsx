import React, { useCallback, useEffect, useState } from "react";
import type { ClientLead, LeadReminder } from "../types/clientPortal.types";
import { clientPortalService } from "../services/clientPortal.service";

interface LeadReminderModalProps {
  lead: ClientLead;
  isOpen: boolean;
  onClose: () => void;
  onReminderUpdated?: () => void;
}

export const LeadReminderModal: React.FC<LeadReminderModalProps> = ({
  lead,
  isOpen,
  onClose,
  onReminderUpdated,
}) => {
  const [reminders, setReminders] = useState<LeadReminder[]>([]);
  const [loading, setLoading] = useState(false);
  const [reminderFetchError, setReminderFetchError] = useState<string | null>(null);
  const [updatingReminderId, setUpdatingReminderId] = useState<string | null>(null);

  // New reminder form state
  const [reminderAt, setReminderAt] = useState<string>("");
  const [note, setNote] = useState<string>("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const [currentTime, setCurrentTime] = useState<number>(0);

  const fetchReminders = useCallback(async () => {
    setLoading(true);
    setReminderFetchError(null);
    try {
      const data = await clientPortalService.getLeadDetails(lead.id);
      setReminders(data.reminders || []);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : "Failed to load reminders. Please try again.";
      setReminderFetchError(msg);
    } finally {
      setLoading(false);
    }
  }, [lead.id]);

  useEffect(() => {
    let isMounted = true;
    if (isOpen) {
      const timer = setTimeout(() => {
        if (!isMounted) return;
        setCurrentTime(Date.now());
        setReminderAt("");
        setNote("");
        setErrorMessage(null);
        void fetchReminders();
      }, 0);

      return () => {
        isMounted = false;
        clearTimeout(timer);
      };
    }
  }, [isOpen, fetchReminders]);

  if (!isOpen) return null;

  const handleCreateReminder = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage(null);

    if (!reminderAt) {
      setErrorMessage("Please select a reminder date and time.");
      return;
    }

    // Convert local datetime to ISO string with timezone
    const localDate = new Date(reminderAt);
    if (isNaN(localDate.getTime())) {
      setErrorMessage("Invalid reminder date selected.");
      return;
    }

    setSubmitting(true);
    try {
      await clientPortalService.createReminder(lead.id, {
        reminder_at: localDate.toISOString(),
        note: note.trim() || undefined,
      });

      setReminderAt("");
      setNote("");
      await fetchReminders();
      onReminderUpdated?.();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to create reminder.";
      setErrorMessage(msg);
    } finally {
      setSubmitting(false);
    }
  };

  const handleStatusChange = async (
    reminderId: string,
    newStatus: "completed" | "cancelled"
  ) => {
    if (updatingReminderId) return;
    setUpdatingReminderId(reminderId);
    setErrorMessage(null);

    try {
      await clientPortalService.updateReminderStatus(reminderId, newStatus);
      await fetchReminders();
      onReminderUpdated?.();
    } catch (err) {
      const msg =
        err instanceof Error ? err.message : "Failed to update reminder.";
      setErrorMessage(msg);
    } finally {
      setUpdatingReminderId(null);
    }
  };

  const formatReminderTime = (isoString: string) => {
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
      <div className="relative my-8 w-full max-w-lg rounded-2xl bg-white shadow-2xl border border-slate-200">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4.5">
          <div>
            <h2 className="text-lg font-bold text-slate-900">
              Lead Follow-ups
            </h2>
            <p className="mt-0.5 text-xs text-slate-500">
              Lead: <strong className="text-slate-700">{lead.full_name || "Lead"}</strong>
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
            aria-label="Close"
          >
            &times;
          </button>
        </div>

        {/* Existing Reminders List */}
        <div className="p-6 border-b border-slate-100">
          <h3 className="mb-3 text-xs font-semibold uppercase tracking-wider text-slate-500">
            Scheduled Follow-ups
          </h3>

          {loading ? (
            <p className="text-xs text-slate-400 italic">Loading reminders...</p>
          ) : reminderFetchError ? (
            <div className="rounded-xl border border-red-200 bg-red-50/60 p-3 text-xs text-red-800 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <svg
                  className="h-4 w-4 shrink-0 text-red-500"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                <span>{reminderFetchError}</span>
              </div>
              <button
                type="button"
                onClick={() => void fetchReminders()}
                className="rounded-lg border border-red-300 bg-white px-2 py-1 text-2xs font-semibold text-red-700 hover:bg-red-50 shrink-0 transition cursor-pointer"
              >
                Retry
              </button>
            </div>
          ) : reminders.length === 0 ? (
            <p className="text-xs text-slate-400 italic">
              No follow-up reminders scheduled for this lead yet.
            </p>
          ) : (
            <div className="space-y-2.5 max-h-48 overflow-y-auto pr-1">
              {reminders.map((rem) => {
                const isPending = rem.status === "pending";
                const isOverdue =
                  isPending && new Date(rem.reminder_at).getTime() < currentTime;

                return (
                  <div
                    key={rem.id}
                    className={`flex items-start justify-between rounded-xl p-3 text-xs border ${
                      rem.status === "completed"
                        ? "bg-slate-50 border-slate-200 text-slate-400"
                        : isOverdue
                        ? "bg-red-50/70 border-red-200 text-slate-900"
                        : "bg-amber-50/60 border-amber-200 text-slate-900"
                    }`}
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">
                          {formatReminderTime(rem.reminder_at)}
                        </span>
                        {isOverdue && (
                          <span className="rounded-md bg-red-100 px-1.5 py-0.2 text-2xs font-bold text-red-700 uppercase">
                            Overdue
                          </span>
                        )}
                        <span
                          className={`rounded-md px-1.5 py-0.2 text-2xs font-semibold capitalize ${
                            rem.status === "completed"
                              ? "bg-emerald-100 text-emerald-800"
                              : rem.status === "cancelled"
                              ? "bg-slate-200 text-slate-600"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {rem.status}
                        </span>
                      </div>
                      {rem.note && (
                        <p className="mt-1 text-slate-600 text-xs">{rem.note}</p>
                      )}
                    </div>

                    {isPending && (
                      <button
                        type="button"
                        disabled={updatingReminderId === rem.id}
                        onClick={() => handleStatusChange(rem.id, "completed")}
                        className="rounded-lg bg-emerald-600 px-2.5 py-1 text-2xs font-semibold text-white shadow-xs hover:bg-emerald-700 shrink-0 ml-2 disabled:cursor-not-allowed disabled:opacity-50 inline-flex items-center gap-1 cursor-pointer"
                      >
                        {updatingReminderId === rem.id ? (
                          <>
                            <span className="h-2.5 w-2.5 animate-spin rounded-full border border-white border-t-transparent" />
                            <span>Updating...</span>
                          </>
                        ) : (
                          "Mark Done"
                        )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Schedule New Reminder Form */}
        <form onSubmit={handleCreateReminder} className="p-6 space-y-3.5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-700">
            Schedule Follow-up
          </h3>

          <div>
            <label
              htmlFor="reminder-datetime"
              className="mb-1 block text-2xs font-semibold uppercase tracking-wider text-slate-500"
            >
              Follow-up Date & Time
            </label>
            <input
              id="reminder-datetime"
              type="datetime-local"
              value={reminderAt}
              onChange={(e) => setReminderAt(e.target.value)}
              required
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
            />
          </div>

          <div>
            <label
              htmlFor="reminder-note"
              className="mb-1 block text-2xs font-semibold uppercase tracking-wider text-slate-500"
            >
              Follow-up Note (e.g. Call back for quotation)
            </label>
            <input
              id="reminder-note"
              type="text"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="e.g. Discuss revised pricing with manager"
              className="w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-red-500 focus:ring-2 focus:ring-red-100"
            />
          </div>

          {errorMessage && (
            <div className="rounded-xl bg-red-50 p-2.5 text-xs text-red-700 border border-red-200">
              {errorMessage}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl border border-slate-200 px-4 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-xl bg-gradient-to-r from-red-600 to-rose-600 px-4 py-2 text-xs font-semibold text-white shadow-xs hover:from-red-700 hover:to-rose-700 disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save Follow-up"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
