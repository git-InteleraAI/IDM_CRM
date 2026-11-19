import React, { useCallback, useEffect, useState } from "react";
import { clientPortalService } from "../services/clientPortal.service.ts";
import type {
  ContentItem,
  ContentItemStatus,
  ContentType,
} from "../types/clientPortal.types.ts";

interface ReelsPostsTabProps {
  reelsCommitment?: number;
  postsCommitment?: number;
  reelsPublished?: number;
  postsPublished?: number;
}

const STATUS_CONFIG: Record<
  ContentItemStatus,
  { label: string; badgeClass: string }
> = {
  editing: {
    label: "Editing",
    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
  },
  review: {
    label: "In Review",
    badgeClass: "bg-amber-100 text-amber-800 border-amber-200",
  },
  approved: {
    label: "Approved",
    badgeClass: "bg-blue-100 text-blue-800 border-blue-200",
  },
  published: {
    label: "Published",
    badgeClass: "bg-emerald-100 text-emerald-800 border-emerald-200",
  },
};

function formatDate(isoDate: string | null | undefined): string {
  if (!isoDate) return "—";
  try {
    const d = new Date(isoDate);
    if (Number.isNaN(d.getTime())) return isoDate;
    return d.toLocaleDateString("en-GB", {
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  } catch {
    return isoDate;
  }
}

export const ReelsPostsTab: React.FC<ReelsPostsTabProps> = ({
  reelsCommitment = 0,
  postsCommitment = 0,
  reelsPublished,
  postsPublished,
}) => {
  const [items, setItems] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [activeTypeTab, setActiveTypeTab] = useState<ContentType | "all">("all");
  const [activeStatusTab, setActiveStatusTab] = useState<ContentItemStatus | "all">("all");

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filters: { content_type?: string; status?: string } = {};
      if (activeTypeTab !== "all") filters.content_type = activeTypeTab;
      if (activeStatusTab !== "all") filters.status = activeStatusTab;

      const data = await clientPortalService.getClientContentItems(filters);
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load content feed.");
    } finally {
      setLoading(false);
    }
  }, [activeTypeTab, activeStatusTab]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadItems();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadItems]);

  // Derived counts from items if not directly provided
  const publishedReelsCount =
    reelsPublished !== undefined
      ? reelsPublished
      : items.filter((i) => i.content_type === "reel" && i.status === "published").length;

  const publishedPostsCount =
    postsPublished !== undefined
      ? postsPublished
      : items.filter((i) => i.content_type === "post" && i.status === "published").length;

  return (
    <div className="space-y-6">
      {/* Commitment Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
        {/* Reels Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-2xs font-bold uppercase tracking-wider text-slate-500">
              Reels This Month
            </span>
            <span className="rounded-md bg-purple-50 px-2 py-0.5 text-2xs font-semibold text-purple-700">
              Monthly Target: {reelsCommitment}
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {publishedReelsCount}
            </span>
            <span className="text-xs text-slate-500 font-medium">
              / {reelsCommitment} published
            </span>
          </div>
          <div className="mt-3">
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-purple-600 rounded-full transition-all duration-500"
                style={{
                  width: `${
                    reelsCommitment > 0
                      ? Math.min(100, Math.round((publishedReelsCount / reelsCommitment) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
          <p className="mt-2 text-2xs text-slate-500">
            Short-form video production and editing for your brand.
          </p>
        </div>

        {/* Posts Card */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex items-center justify-between">
            <span className="text-2xs font-bold uppercase tracking-wider text-slate-500">
              Posts This Month
            </span>
            <span className="rounded-md bg-sky-50 px-2 py-0.5 text-2xs font-semibold text-sky-700">
              Monthly Target: {postsCommitment}
            </span>
          </div>
          <div className="mt-3 flex items-baseline gap-2">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {publishedPostsCount}
            </span>
            <span className="text-xs text-slate-500 font-medium">
              / {postsCommitment} published
            </span>
          </div>
          <div className="mt-3">
            <div className="h-1.5 w-full bg-slate-100 rounded-full overflow-hidden">
              <div
                className="h-full bg-sky-600 rounded-full transition-all duration-500"
                style={{
                  width: `${
                    postsCommitment > 0
                      ? Math.min(100, Math.round((publishedPostsCount / postsCommitment) * 100))
                      : 0
                  }%`,
                }}
              />
            </div>
          </div>
          <p className="mt-2 text-2xs text-slate-500">
            Static and carousel graphic posts for your brand.
          </p>
        </div>
      </div>

      {/* Content Feed Section */}
      <div className="rounded-2xl border border-slate-200 bg-white shadow-xs overflow-hidden">
        {/* Header & Filter Controls */}
        <div className="border-b border-slate-100 p-4 sm:p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h3 className="text-sm font-bold text-slate-900">
              Your Published Content
            </h3>
            <p className="text-2xs text-slate-500 mt-0.5">
              Feed of approved short-form reels and creative posts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Type Filters */}
            <div className="inline-flex rounded-xl bg-slate-100 p-1 text-xs">
              <button
                type="button"
                onClick={() => setActiveTypeTab("all")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  activeTypeTab === "all"
                    ? "bg-white text-slate-900 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                All Content
              </button>
              <button
                type="button"
                onClick={() => setActiveTypeTab("reel")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  activeTypeTab === "reel"
                    ? "bg-white text-purple-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Reels
              </button>
              <button
                type="button"
                onClick={() => setActiveTypeTab("post")}
                className={`rounded-lg px-2.5 py-1 text-xs font-semibold transition cursor-pointer ${
                  activeTypeTab === "post"
                    ? "bg-white text-sky-700 shadow-xs"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                Posts
              </button>
            </div>

            {/* Status Dropdown */}
            <select
              value={activeStatusTab}
              onChange={(e) => setActiveStatusTab(e.target.value as ContentItemStatus | "all")}
              className="rounded-xl border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:border-slate-300 focus:border-slate-400 focus:outline-hidden cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="published">Published</option>
              <option value="approved">Approved</option>
              <option value="review">In Review</option>
              <option value="editing">Editing</option>
            </select>
          </div>
        </div>

        {/* Content Table or State */}
        {loading ? (
          <div className="p-8 space-y-4">
            {[1, 2, 3].map((n) => (
              <div key={n} className="flex items-center justify-between animate-pulse">
                <div className="space-y-2">
                  <div className="h-4 w-48 bg-slate-100 rounded-md" />
                  <div className="h-3 w-64 bg-slate-50 rounded-md" />
                </div>
                <div className="h-6 w-20 bg-slate-100 rounded-full" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="p-8 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-rose-50 text-rose-500">
              <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
                />
              </svg>
            </div>
            <h4 className="mt-3 text-sm font-bold text-slate-900">Failed to load content</h4>
            <p className="mt-1 text-xs text-slate-500">{error}</p>
            <button
              type="button"
              onClick={() => void loadItems()}
              className="mt-4 rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-800 transition cursor-pointer"
            >
              Try Again
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 text-center text-slate-500">
            <div className="flex flex-col items-center justify-center gap-2 max-w-sm mx-auto">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-400">
                <svg className="h-6 w-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={1.5}
                    d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
                  />
                </svg>
              </div>
              <p className="text-xs font-semibold text-slate-900">No posts published yet</p>
              <p className="text-2xs text-slate-500 leading-relaxed">
                Your monthly targets are active. Published reels and posts with live links will appear here as each post goes live.
              </p>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="bg-slate-50/80 text-2xs font-semibold uppercase tracking-wider text-slate-500 border-b border-slate-200">
                <tr>
                  <th className="py-3 px-4">Title & Details</th>
                  <th className="py-3 px-4">Type</th>
                  <th className="py-3 px-4">Scheduled Date</th>
                  <th className="py-3 px-4">Status</th>
                  <th className="py-3 px-4 text-right">Instagram Link</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {items.map((item) => {
                  const statusConf = STATUS_CONFIG[item.status] || {
                    label: item.status,
                    badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
                  };

                  return (
                    <tr key={item.id} className="hover:bg-slate-50/50 transition">
                      {/* Title & Description */}
                      <td className="py-3.5 px-4 max-w-xs sm:max-w-md">
                        <p className="font-semibold text-slate-900">{item.title}</p>
                        {item.description && (
                          <p className="mt-0.5 text-2xs text-slate-500 line-clamp-2">
                            {item.description}
                          </p>
                        )}
                      </td>

                      {/* Content Type */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        {item.content_type === "reel" ? (
                          <span className="inline-flex items-center gap-1 rounded-md bg-purple-50 px-2 py-0.5 text-2xs font-semibold text-purple-700 border border-purple-200/60">
                            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M15 10l4.553-2.276A1 1 0 0121 8.618v6.764a1 1 0 01-1.447.894L15 14M5 18h8a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v8a2 2 0 002 2z"
                              />
                            </svg>
                            Reel
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-2 py-0.5 text-2xs font-semibold text-sky-700 border border-sky-200/60">
                            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M4 16l4.586-4.586a2 2 0 012.828 0L16 16m-2-2l1.586-1.586a2 2 0 012.828 0L20 14m-6-6h.01M6 20h12a2 2 0 002-2V6a2 2 0 00-2-2H6a2 2 0 00-2 2v12a2 2 0 002 2z"
                              />
                            </svg>
                            Post
                          </span>
                        )}
                      </td>

                      {/* Scheduled Date */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-slate-600">
                        {formatDate(item.scheduled_date)}
                      </td>

                      {/* Status */}
                      <td className="py-3.5 px-4 whitespace-nowrap">
                        <span
                          className={`inline-flex items-center rounded-md border px-2 py-0.5 text-2xs font-semibold ${statusConf.badgeClass}`}
                        >
                          {statusConf.label}
                        </span>
                      </td>

                      {/* Instagram Link */}
                      <td className="py-3.5 px-4 whitespace-nowrap text-right">
                        {item.status === "published" && item.published_url ? (
                          <a
                            href={item.published_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1.5 rounded-lg bg-pink-50 px-2.5 py-1 text-2xs font-semibold text-pink-700 border border-pink-200 hover:bg-pink-100 transition"
                          >
                            <svg
                              className="h-3.5 w-3.5 fill-current"
                              viewBox="0 0 24 24"
                            >
                              <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z" />
                            </svg>
                            <span>View on Instagram</span>
                            <svg className="h-3 w-3" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                              <path
                                strokeLinecap="round"
                                strokeLinejoin="round"
                                strokeWidth={2}
                                d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                              />
                            </svg>
                          </a>
                        ) : (
                          <span className="text-2xs font-medium text-slate-400 italic">
                            In Production
                          </span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
