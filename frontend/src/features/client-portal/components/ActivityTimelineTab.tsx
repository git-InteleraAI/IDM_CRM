import React, { useEffect, useState, useCallback } from "react";
import type { ClientActivityItem } from "../types/clientPortal.types.ts";
import { clientPortalService } from "../services/clientPortal.service.ts";

export const ActivityTimelineTab: React.FC = () => {
  const [activities, setActivities] = useState<ClientActivityItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchActivities = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await clientPortalService.getClientActivities(50);
      setActivities(items);
    } catch (err) {
      console.error("Failed to load client activity timeline:", err);
      setError(
        err instanceof Error
          ? err.message
          : "Failed to load activity timeline. Please try again."
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    let isMounted = true;
    const timer = setTimeout(() => {
      if (isMounted) {
        void fetchActivities();
      }
    }, 0);

    return () => {
      isMounted = false;
      clearTimeout(timer);
    };
  }, [fetchActivities]);

  const formatActivityTime = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleString("en-US", {
        month: "short",
        day: "2-digit",
        year: "numeric",
        hour: "2-digit",
        minute: "2-digit",
      });
    } catch {
      return isoString;
    }
  };

  const getActivityBadge = (type: string) => {
    const lower = type.toLowerCase();
    if (lower.includes("status")) {
      return "bg-blue-50 text-blue-700 border-blue-200";
    }
    if (lower.includes("comment") || lower.includes("note")) {
      return "bg-purple-50 text-purple-700 border-purple-200";
    }
    if (lower.includes("call") || lower.includes("date")) {
      return "bg-amber-50 text-amber-700 border-amber-200";
    }
    return "bg-slate-100 text-slate-700 border-slate-200";
  };

  return (
    <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
      {/* Header */}
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between border-b border-slate-100 p-4 sm:p-5">
        <div>
          <h3 className="text-sm font-bold text-slate-900">
            Activity Timeline
          </h3>
          <p className="text-2xs text-slate-500 mt-0.5">
            Real-time chronological log of lead status transitions, notes, and call updates.
          </p>
        </div>
        <button
          type="button"
          disabled={loading}
          onClick={() => void fetchActivities()}
          className="inline-flex items-center gap-1.5 self-start sm:self-center rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer disabled:opacity-50"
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

      {/* Content Table / List */}
      <div className="overflow-x-auto">
        <table className="w-full text-left text-xs">
          <thead className="bg-slate-50/80 text-2xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
            <tr>
              <th className="py-3 px-4">Activity</th>
              <th className="py-3 px-4">Short Description</th>
              <th className="py-3 px-4">Related Item</th>
              <th className="py-3 px-4 text-right">Date & Time</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {loading ? (
              <tr>
                <td colSpan={4} className="py-12 text-center text-slate-400">
                  <div className="flex flex-col items-center gap-2">
                    <div className="h-6 w-6 animate-spin rounded-full border-2 border-red-500 border-t-transparent" />
                    <span className="text-xs">Loading activity timeline...</span>
                  </div>
                </td>
              </tr>
            ) : error ? (
              <tr>
                <td colSpan={4} className="py-12 text-center">
                  <div className="flex flex-col items-center justify-center gap-2">
                    <p className="text-xs font-semibold text-slate-900">
                      Failed to load activity timeline
                    </p>
                    <p className="text-2xs text-slate-500 max-w-sm">{error}</p>
                    <button
                      type="button"
                      onClick={() => void fetchActivities()}
                      className="mt-1 inline-flex items-center gap-1.5 rounded-lg border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 transition cursor-pointer"
                    >
                      Retry
                    </button>
                  </div>
                </td>
              </tr>
            ) : activities.length === 0 ? (
              <tr>
                <td colSpan={4} className="py-16 text-center text-slate-500">
                  <div className="flex flex-col items-center justify-center gap-1.5 max-w-sm mx-auto">
                    <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-100 text-slate-400">
                      <svg
                        className="h-5 w-5"
                        fill="none"
                        viewBox="0 0 24 24"
                        stroke="currentColor"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          strokeWidth={1.5}
                          d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                        />
                      </svg>
                    </div>
                    <p className="text-xs font-semibold text-slate-900">
                      No activity recorded yet
                    </p>
                    <p className="text-2xs text-slate-400">
                      Actions taken on leads, such as status changes and notes, will appear here chronologically.
                    </p>
                  </div>
                </td>
              </tr>
            ) : (
              activities.map((item) => (
                <tr key={item.id} className="hover:bg-slate-50/80 transition-colors">
                  {/* Activity Type Badge */}
                  <td className="py-3 px-4 whitespace-nowrap">
                    <span
                      className={`inline-flex items-center rounded-md border px-2 py-0.5 text-2xs font-semibold capitalize ${getActivityBadge(
                        item.activity_type
                      )}`}
                    >
                      {item.activity_type.replace("_", " ")}
                    </span>
                  </td>

                  {/* Short Description */}
                  <td className="py-3 px-4 max-w-md text-slate-800">
                    <span className="font-medium">{item.description}</span>
                  </td>

                  {/* Related Item (Lead Name) */}
                  <td className="py-3 px-4 whitespace-nowrap text-slate-600">
                    <span className="font-semibold text-slate-900">
                      {item.lead_name || "Lead"}
                    </span>
                  </td>

                  {/* Date and Time */}
                  <td className="py-3 px-4 whitespace-nowrap text-right text-slate-500 text-2xs font-medium">
                    {formatActivityTime(item.created_at)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
