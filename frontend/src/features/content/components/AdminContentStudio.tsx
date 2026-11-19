import { useCallback, useEffect, useState } from "react";
import { contentService } from "../services/content.service";
import { ContentItemModal } from "./ContentItemModal";
import type {
  ContentItem,
  ContentItemFilters,
  ContentItemStatus,
  ContentType,
} from "../types/content.types";
import type { Client } from "../../clients/services/client.service";

interface AdminContentStudioProps {
  clientId: string;
  client: Client;
  onRefreshWorkspace?: () => void;
}

const STATUS_CONFIG: Record<
  ContentItemStatus,
  { label: string; badgeClass: string; step: number }
> = {
  editing: {
    label: "Editing",
    badgeClass: "bg-[#F3EFE8] text-[#77716A] border-[#E7E2DA]",
    step: 1,
  },
  review: {
    label: "In Review",
    badgeClass: "bg-[#D99127]/10 text-[#D99127] border-[#D99127]/30",
    step: 2,
  },
  approved: {
    label: "Approved",
    badgeClass: "bg-[#3567A8]/10 text-[#3567A8] border-[#3567A8]/30",
    step: 3,
  },
  published: {
    label: "Published",
    badgeClass: "bg-[#16845B]/10 text-[#16845B] border-[#16845B]/30",
    step: 4,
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

export function AdminContentStudio({
  clientId,
  client,
  onRefreshWorkspace,
}: AdminContentStudioProps) {
  const [items, setItems] = useState<ContentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [activeTypeTab, setActiveTypeTab] = useState<ContentType | "all">("all");
  const [activeStatusTab, setActiveStatusTab] = useState<ContentItemStatus | "all">("all");

  // Modals
  const [showModal, setShowModal] = useState(false);
  const [editingItem, setEditingItem] = useState<ContentItem | null>(null);

  const loadItems = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const filters: ContentItemFilters = {};
      if (activeTypeTab !== "all") filters.content_type = activeTypeTab;
      if (activeStatusTab !== "all") filters.status = activeStatusTab;

      const data = await contentService.getContentItems(clientId, filters);
      setItems(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load content items.");
    } finally {
      setLoading(false);
    }
  }, [clientId, activeTypeTab, activeStatusTab]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void loadItems();
    }, 0);
    return () => clearTimeout(timer);
  }, [loadItems]);

  const handleOpenCreateModal = () => {
    setEditingItem(null);
    setShowModal(true);
  };

  const handleOpenEditModal = (item: ContentItem) => {
    setEditingItem(item);
    setShowModal(true);
  };

  const handleDeleteItem = async (item: ContentItem) => {
    if (
      !window.confirm(
        `Are you sure you want to delete "${item.title}"? This action cannot be undone.`
      )
    ) {
      return;
    }

    try {
      await contentService.deleteContentItem(clientId, item.id);
      void loadItems();
      onRefreshWorkspace?.();
    } catch (err) {
      window.alert(
        err instanceof Error ? err.message : "Failed to delete content item."
      );
    }
  };

  const handleQuickStatusChange = async (
    item: ContentItem,
    newStatus: ContentItemStatus
  ) => {
    if (newStatus === "published" && !item.published_url) {
      // Need URL before publishing
      handleOpenEditModal(item);
      return;
    }

    try {
      await contentService.updateContentItem(clientId, item.id, {
        status: newStatus,
      });
      void loadItems();
      onRefreshWorkspace?.();
    } catch (err) {
      window.alert(
        err instanceof Error ? err.message : "Failed to update status."
      );
    }
  };

  // Pipeline calculations
  const totalReels = items.filter((i) => i.content_type === "reel").length;
  const publishedReels = items.filter(
    (i) => i.content_type === "reel" && i.status === "published"
  ).length;

  const totalPosts = items.filter((i) => i.content_type === "post").length;
  const publishedPosts = items.filter(
    (i) => i.content_type === "post" && i.status === "published"
  ).length;

  const editingCount = items.filter((i) => i.status === "editing").length;
  const reviewCount = items.filter((i) => i.status === "review").length;
  const approvedCount = items.filter((i) => i.status === "approved").length;
  const publishedCount = items.filter((i) => i.status === "published").length;

  return (
    <div className="space-y-6">
      {/* Studio Header Banner */}
      <div className="flex flex-col gap-4 rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-6 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <div className="flex items-center gap-2">
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[#FBF2F2] text-[#B5090B] text-sm font-bold">
              📷
            </span>
            <h2 className="text-lg font-semibold tracking-tight text-[#292929]">
              Instagram Content Studio
            </h2>
          </div>
          <p className="mt-1 text-xs text-[#77716A]">
            Manage Reels and Feed Posts pipeline, scheduling dates, editorial status, and published Instagram links.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={handleOpenCreateModal}
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#B5090B] px-4 py-2 text-sm font-medium text-white shadow-xs hover:bg-[#960709] transition cursor-pointer"
          >
            <span>+</span> Add Content
          </button>
        </div>
      </div>

      {/* Target & Pipeline Metric Cards */}
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6">
        {/* Reels Target */}
        <div className="rounded-xl border border-[#B5090B]/20 bg-[#FBF2F2] p-4">
          <span className="text-2xs font-semibold uppercase tracking-wider text-[#B5090B]">
            Reels Target
          </span>
          <p className="mt-1 text-2xl font-semibold text-[#B5090B] tabular-nums">
            {publishedReels}{" "}
            <span className="text-xs font-normal text-[#77716A]">
              / {client.monthly_reels_commitment}
            </span>
          </p>
          <p className="mt-1 text-3xs text-[#77716A]">
            {publishedReels} published • {totalReels} in pipeline
          </p>
        </div>

        {/* Posts Target */}
        <div className="rounded-xl border border-[#E7E2DA] bg-[#F3EFE8] p-4">
          <span className="text-2xs font-semibold uppercase tracking-wider text-[#292929]">
            Posts Target
          </span>
          <p className="mt-1 text-2xl font-semibold text-[#292929] tabular-nums">
            {publishedPosts}{" "}
            <span className="text-xs font-normal text-[#77716A]">
              / {client.monthly_posts_commitment}
            </span>
          </p>
          <p className="mt-1 text-3xs text-[#77716A]">
            {publishedPosts} published • {totalPosts} in pipeline
          </p>
        </div>

        {/* Editing */}
        <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] p-4">
          <span className="text-2xs font-semibold uppercase tracking-wider text-[#77716A]">
            1. Editing
          </span>
          <p className="mt-1 text-2xl font-semibold text-[#292929] tabular-nums">
            {editingCount}
          </p>
          <p className="mt-1 text-3xs text-[#77716A]">Drafts / In Production</p>
        </div>

        {/* In Review */}
        <div className="rounded-xl border border-[#D99127]/20 bg-[#D99127]/10 p-4">
          <span className="text-2xs font-semibold uppercase tracking-wider text-[#D99127]">
            2. In Review
          </span>
          <p className="mt-1 text-2xl font-semibold text-[#D99127] tabular-nums">
            {reviewCount}
          </p>
          <p className="mt-1 text-3xs text-[#D99127]">Awaiting Client Review</p>
        </div>

        {/* Approved */}
        <div className="rounded-xl border border-[#3567A8]/20 bg-[#3567A8]/10 p-4">
          <span className="text-2xs font-semibold uppercase tracking-wider text-[#3567A8]">
            3. Approved
          </span>
          <p className="mt-1 text-2xl font-semibold text-[#3567A8] tabular-nums">
            {approvedCount}
          </p>
          <p className="mt-1 text-3xs text-[#3567A8]">Ready for Publishing</p>
        </div>

        {/* Published */}
        <div className="rounded-xl border border-[#16845B]/20 bg-[#16845B]/10 p-4">
          <span className="text-2xs font-semibold uppercase tracking-wider text-[#16845B]">
            4. Published
          </span>
          <p className="mt-1 text-2xl font-semibold text-[#16845B] tabular-nums">
            {publishedCount}
          </p>
          <p className="mt-1 text-3xs text-[#16845B]">Live on Instagram</p>
        </div>
      </div>

      {/* Filter Tabs & Content Table */}
      <div className="rounded-xl border border-[#E7E2DA] bg-[#FFFFFF] overflow-hidden">
        {/* Navigation / Filters Header */}
        <div className="border-b border-[#E7E2DA] p-4 sm:flex sm:items-center sm:justify-between sm:gap-4">
          {/* Content Type Filter */}
          <div className="flex gap-1.5 overflow-x-auto text-xs pb-2 sm:pb-0">
            <button
              type="button"
              onClick={() => setActiveTypeTab("all")}
              className={`rounded-lg px-3 py-1.5 font-medium transition cursor-pointer ${
                activeTypeTab === "all"
                  ? "bg-[#292929] text-white"
                  : "bg-[#F3EFE8] text-[#77716A] hover:bg-[#E7E2DA] hover:text-[#292929]"
              }`}
            >
              All Content ({items.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTypeTab("reel")}
              className={`rounded-lg px-3 py-1.5 font-medium transition flex items-center gap-1 cursor-pointer ${
                activeTypeTab === "reel"
                  ? "bg-[#B5090B] text-white"
                  : "bg-[#FBF2F2] text-[#B5090B] hover:bg-[#B5090B]/10"
              }`}
            >
              <span>🎬</span> Reels ({totalReels})
            </button>
            <button
              type="button"
              onClick={() => setActiveTypeTab("post")}
              className={`rounded-lg px-3 py-1.5 font-medium transition flex items-center gap-1 cursor-pointer ${
                activeTypeTab === "post"
                  ? "bg-[#292929] text-white"
                  : "bg-[#F3EFE8] text-[#292929] hover:bg-[#E7E2DA]"
              }`}
            >
              <span>🖼️</span> Posts ({totalPosts})
            </button>
          </div>

          {/* Status Filter Dropdown */}
          <div className="flex items-center gap-2">
            <span className="text-2xs font-semibold uppercase tracking-wider text-[#77716A]">
              Status:
            </span>
            <select
              value={activeStatusTab}
              onChange={(e) =>
                setActiveStatusTab(e.target.value as ContentItemStatus | "all")
              }
              className="rounded-lg border border-[#E7E2DA] bg-white px-3 py-1.5 text-xs font-medium text-[#292929] focus:border-[#B5090B] focus:outline-none cursor-pointer"
            >
              <option value="all">All Statuses</option>
              <option value="editing">Editing (Draft)</option>
              <option value="review">In Review</option>
              <option value="approved">Approved</option>
              <option value="published">Published</option>
            </select>
          </div>
        </div>

        {/* Content Table */}
        {loading ? (
          <div className="py-16 text-center">
            <div className="inline-block h-6 w-6 animate-spin rounded-full border-2 border-solid border-[#B5090B] border-r-transparent"></div>
            <p className="mt-2 text-xs text-[#77716A]">Loading content items...</p>
          </div>
        ) : error ? (
          <div className="p-8 text-center">
            <p className="text-xs font-semibold text-[#B5090B]">{error}</p>
            <button
              type="button"
              onClick={() => void loadItems()}
              className="mt-2 rounded-lg bg-[#B5090B]/10 px-3 py-1 text-2xs font-semibold text-[#B5090B] hover:bg-[#B5090B]/20"
            >
              Retry
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="py-16 text-center text-[#77716A]">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-[#F3EFE8] text-[#77716A] text-xl">
              📷
            </div>
            <p className="mt-3 text-xs font-semibold text-[#292929]">
              No content items found
            </p>
            <p className="mt-1 text-2xs text-[#77716A] max-w-sm mx-auto">
              Get started by creating an Instagram Reel or Graphic Feed Post for {client.business_name || client.name}.
            </p>
            <div className="mt-4 flex justify-center">
              <button
                type="button"
                onClick={handleOpenCreateModal}
                className="rounded-lg bg-[#B5090B] px-4 py-2 text-xs font-medium text-white shadow-xs hover:bg-[#960709] transition cursor-pointer"
              >
                + Add Content
              </button>
            </div>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead className="bg-[#F3EFE8] text-2xs font-semibold uppercase tracking-wider text-[#77716A] border-b border-[#E7E2DA]">
                <tr>
                  <th className="py-3 px-4 min-w-[200px]">Content Item</th>
                  <th className="py-3 px-4 w-28">Type</th>
                  <th className="py-3 px-4 w-32">Scheduled Date</th>
                  <th className="py-3 px-4 w-44">Pipeline Status</th>
                  <th className="py-3 px-4 min-w-[160px]">Instagram Link</th>
                  <th className="py-3 px-4 w-24 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#E7E2DA] text-[#292929]">
                {items.map((item) => {
                  const statusInfo = STATUS_CONFIG[item.status] || STATUS_CONFIG.editing;
                  return (
                    <tr key={item.id} className="hover:bg-[#F3EFE8]/50 transition">
                      {/* Title & Description */}
                      <td className="py-3 px-4">
                        <div className="font-semibold text-[#292929]">
                          {item.title}
                        </div>
                        {item.description && (
                          <p className="mt-0.5 line-clamp-1 text-2xs text-[#77716A]">
                            {item.description}
                          </p>
                        )}
                      </td>

                      {/* Content Type */}
                      <td className="py-3 px-4">
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-2xs font-semibold uppercase tracking-wider ${
                            item.content_type === "reel"
                              ? "bg-[#FBF2F2] text-[#B5090B] border border-[#B5090B]/20"
                              : "bg-[#F3EFE8] text-[#292929] border border-[#E7E2DA]"
                          }`}
                        >
                          {item.content_type === "reel" ? "🎬 Reel" : "🖼️ Post"}
                        </span>
                      </td>

                      {/* Scheduled Date */}
                      <td className="py-3 px-4 text-[#292929] font-medium">
                        {formatDate(item.scheduled_date)}
                      </td>

                      {/* Status Transition Dropdown */}
                      <td className="py-3 px-4">
                        <div className="flex items-center gap-1.5">
                          <span
                            className={`rounded px-2 py-0.5 text-2xs font-semibold uppercase tracking-wider border ${statusInfo.badgeClass}`}
                          >
                            {statusInfo.label}
                          </span>
                          <select
                            value={item.status}
                            onChange={(e) =>
                              void handleQuickStatusChange(
                                item,
                                e.target.value as ContentItemStatus
                              )
                            }
                            aria-label={`Change status for ${item.title}`}
                            className="rounded border border-[#E7E2DA] bg-white px-1.5 py-0.5 text-2xs font-medium text-[#292929] focus:border-[#B5090B] focus:outline-none cursor-pointer"
                          >
                            <option value="editing">Editing</option>
                            <option value="review">Review</option>
                            <option value="approved">Approved</option>
                            <option value="published">Published</option>
                          </select>
                        </div>
                      </td>

                      {/* Published Instagram Link */}
                      <td className="py-3 px-4">
                        {item.published_url ? (
                          <a
                            href={item.published_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 rounded-md bg-[#FBF2F2] px-2 py-1 text-2xs font-semibold text-[#B5090B] hover:underline transition"
                          >
                            <span>📷</span>
                            <span className="truncate max-w-[130px]">
                              View on Instagram
                            </span>
                            <span>↗</span>
                          </a>
                        ) : item.status === "published" ? (
                          <span className="text-2xs text-[#B5090B] font-medium">
                            Missing URL
                          </span>
                        ) : (
                          <span className="text-2xs text-[#77716A] italic">
                            Not published yet
                          </span>
                        )}
                      </td>

                      {/* Actions */}
                      <td className="py-3 px-4 text-right">
                        <div className="flex items-center justify-end gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleOpenEditModal(item)}
                            className="rounded-md p-1.5 text-[#77716A] hover:bg-[#FBF2F2] hover:text-[#B5090B] transition cursor-pointer"
                            title="Edit content details"
                          >
                            ✎
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleDeleteItem(item)}
                            className="rounded-md p-1.5 text-[#77716A] hover:bg-[#FBF2F2] hover:text-[#B5090B] transition cursor-pointer"
                            title="Delete item"
                          >
                            🗑
                          </button>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Content Item Modal */}
      {showModal && (
        <ContentItemModal
          clientId={clientId}
          item={editingItem}
          onClose={() => {
            setShowModal(false);
            setEditingItem(null);
          }}
          onSaved={() => {
            setShowModal(false);
            setEditingItem(null);
            void loadItems();
            onRefreshWorkspace?.();
          }}
        />
      )}
    </div>
  );
}
