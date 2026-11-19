import { useState, type FormEvent } from "react";
import {
  contentService,
  isValidInstagramUrl,
} from "../services/content.service";
import type {
  ContentItem,
  ContentItemStatus,
  ContentType,
} from "../types/content.types";

interface ContentItemModalProps {
  clientId: string;
  item: ContentItem | null;
  initialType?: ContentType;
  onClose: () => void;
  onSaved: (savedItem: ContentItem) => void;
}

export function ContentItemModal({
  clientId,
  item,
  initialType = "reel",
  onClose,
  onSaved,
}: ContentItemModalProps) {
  const isEditing = Boolean(item);

  const [title, setTitle] = useState(item?.title || "");
  const [description, setDescription] = useState(item?.description || "");
  const [contentType, setContentType] = useState<ContentType>(
    item?.content_type || initialType
  );
  const [status, setStatus] = useState<ContentItemStatus>(
    item?.status || "editing"
  );
  const [scheduledDate, setScheduledDate] = useState(
    item?.scheduled_date ? item.scheduled_date.slice(0, 10) : ""
  );
  const [publishedUrl, setPublishedUrl] = useState(item?.published_url || "");

  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const cleanTitle = title.trim();
    if (cleanTitle.length < 2) {
      setError("Title must be at least 2 characters.");
      return;
    }

    if (status === "published") {
      if (!publishedUrl.trim()) {
        setError("Published content requires a valid Instagram URL.");
        return;
      }
      if (!isValidInstagramUrl(publishedUrl)) {
        setError(
          "Please enter a valid Instagram URL (e.g. https://www.instagram.com/reel/...). Other platforms and domains are rejected."
        );
        return;
      }
    } else if (publishedUrl.trim() && !isValidInstagramUrl(publishedUrl)) {
      setError(
        "Invalid Instagram URL. Only URLs on instagram.com or instagr.am are permitted."
      );
      return;
    }

    setLoading(true);
    setError(null);

    try {
      if (isEditing && item) {
        const updated = await contentService.updateContentItem(
          clientId,
          item.id,
          {
            title: cleanTitle,
            description: description.trim() || null,
            content_type: contentType,
            status,
            scheduled_date: scheduledDate || null,
            published_url: publishedUrl.trim() || null,
          }
        );
        onSaved(updated);
      } else {
        const created = await contentService.createContentItem(clientId, {
          title: cleanTitle,
          description: description.trim() || null,
          content_type: contentType,
          platform: "instagram",
          status,
          scheduled_date: scheduledDate || null,
          published_url: publishedUrl.trim() || null,
        });
        onSaved(created);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save content item."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#292929]/50 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !loading) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="content-item-modal-title"
        className="w-full max-w-lg rounded-2xl bg-[#FFFFFF] p-6 shadow-xl border border-[#E7E2DA]"
      >
        <div className="flex items-center justify-between border-b border-[#E7E2DA] pb-4">
          <div className="flex items-center gap-2">
            <span
              className={`flex h-8 w-8 items-center justify-center rounded-lg text-sm font-bold ${
                contentType === "reel"
                  ? "bg-[#FBF2F2] text-[#B5090B]"
                  : "bg-[#F3EFE8] text-[#292929]"
              }`}
            >
              {contentType === "reel" ? "🎬" : "🖼️"}
            </span>
            <div>
              <h2
                id="content-item-modal-title"
                className="text-lg font-semibold text-[#292929]"
              >
                {isEditing ? "Edit Content" : "Add Content"}
              </h2>
              <p className="text-2xs text-[#77716A]">
                Instagram Content Studio • Studio Pipeline
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="rounded-lg p-2 text-[#77716A] hover:bg-[#F3EFE8] hover:text-[#292929] transition cursor-pointer"
          >
            ✕
          </button>
        </div>

        {error && (
          <div className="mt-4 rounded-xl bg-[#B5090B]/10 p-3 text-xs text-[#B5090B] border border-[#B5090B]/30">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {/* Title */}
          <div>
            <label
              htmlFor="content-title"
              className="block text-2xs font-semibold uppercase tracking-wider text-[#77716A]"
            >
              Content Title *
            </label>
            <input
              id="content-title"
              type="text"
              required
              minLength={2}
              maxLength={250}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Autumn Product Teaser Reel"
              className="mt-1 w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-xs text-[#292929] placeholder:text-[#77716A] focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] focus:outline-none"
            />
          </div>

          {/* Type & Platform Row */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="content-type"
                className="block text-2xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Content Type
              </label>
              <select
                id="content-type"
                value={contentType}
                onChange={(e) => setContentType(e.target.value as ContentType)}
                className="mt-1 w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-xs text-[#292929] focus:border-[#B5090B] focus:outline-none"
              >
                <option value="reel">Reel (Short Video)</option>
                <option value="post">Feed Post (Graphic)</option>
              </select>
            </div>

            <div>
              <label className="block text-2xs font-semibold uppercase tracking-wider text-[#77716A]">
                Platform
              </label>
              <div className="mt-1 flex items-center gap-2 rounded-lg border border-[#E7E2DA] bg-[#F3EFE8] px-3 py-2 text-xs text-[#292929] font-medium">
                <span className="text-[#B5090B] font-semibold">📷 Instagram</span>
                <span className="ml-auto text-3xs rounded bg-[#E7E2DA] px-1.5 py-0.5 text-[#292929]">Only</span>
              </div>
            </div>
          </div>

          {/* Status Pipeline & Scheduled Date Row */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="content-status"
                className="block text-2xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Production Status
              </label>
              <select
                id="content-status"
                value={status}
                onChange={(e) => setStatus(e.target.value as ContentItemStatus)}
                className="mt-1 w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-xs font-medium text-[#292929] focus:border-[#B5090B] focus:outline-none"
              >
                <option value="editing">1. Editing</option>
                <option value="review">2. In Review</option>
                <option value="approved">3. Approved</option>
                <option value="published">4. Published</option>
              </select>
            </div>

            <div>
              <label
                htmlFor="content-scheduled-date"
                className="block text-2xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Scheduled / Publish Date
              </label>
              <input
                id="content-scheduled-date"
                type="date"
                value={scheduledDate}
                onChange={(e) => setScheduledDate(e.target.value)}
                className="mt-1 w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-xs text-[#292929] focus:border-[#B5090B] focus:outline-none"
              />
            </div>
          </div>

          {/* Published Instagram URL */}
          <div>
            <div className="flex items-center justify-between">
              <label
                htmlFor="content-url"
                className="block text-2xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Published Instagram URL {status === "published" && <span className="text-[#B5090B]">*</span>}
              </label>
              {publishedUrl && (
                <span
                  className={`text-3xs font-semibold ${
                    isValidInstagramUrl(publishedUrl)
                      ? "text-[#16845B]"
                      : "text-[#B5090B]"
                  }`}
                >
                  {isValidInstagramUrl(publishedUrl)
                    ? "✓ Valid Instagram URL"
                    : "✕ Invalid domain"}
                </span>
              )}
            </div>
            <input
              id="content-url"
              type="url"
              value={publishedUrl}
              onChange={(e) => setPublishedUrl(e.target.value)}
              placeholder="https://www.instagram.com/reel/C8XYZabc123/ or https://instagram.com/p/..."
              className={`mt-1 w-full rounded-lg border px-3 py-2 text-xs text-[#292929] focus:outline-none ${
                publishedUrl && !isValidInstagramUrl(publishedUrl)
                  ? "border-[#B5090B]/50 bg-[#B5090B]/10 focus:border-[#B5090B]"
                  : "border-[#E7E2DA] focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
              }`}
            />
            <p className="mt-1 text-3xs text-[#77716A]">
              Direct Instagram link to the published reel or post. Required when status is Published.
            </p>
          </div>

          {/* Description / Caption notes */}
          <div>
            <label
              htmlFor="content-description"
              className="block text-2xs font-semibold uppercase tracking-wider text-[#77716A]"
            >
              Caption / Creative Notes
            </label>
            <textarea
              id="content-description"
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Add post concept, caption draft, audio hashtags, or editor notes..."
              className="mt-1 w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-xs text-[#292929] focus:border-[#B5090B] focus:outline-none placeholder:text-[#77716A]"
            />
          </div>

          {/* Form Actions */}
          <div className="flex justify-end gap-3 pt-3 border-t border-[#E7E2DA]">
            <button
              type="button"
              onClick={onClose}
              disabled={loading}
              className="rounded-lg border border-[#E7E2DA] bg-white px-4 py-2 text-xs font-medium text-[#292929] hover:bg-[#F3EFE8] transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="rounded-lg bg-[#B5090B] px-5 py-2 text-xs font-semibold text-white shadow-xs hover:bg-[#960709] disabled:opacity-60 transition cursor-pointer"
            >
              {loading ? "Saving..." : isEditing ? "Save Changes" : "Add Content"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
