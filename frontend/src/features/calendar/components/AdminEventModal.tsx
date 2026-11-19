import { useState, type FormEvent } from "react";
import type { ClientCalendarEventItem } from "../../client-portal/types/clientPortal.types";
import { calendarService } from "../services/calendar.service";

interface AdminEventModalProps {
  clientId: string;
  event: ClientCalendarEventItem | null;
  initialDate?: string;
  onClose: () => void;
  onSaved: (event: ClientCalendarEventItem) => void;
}

export function AdminEventModal({
  clientId,
  event,
  initialDate,
  onClose,
  onSaved,
}: AdminEventModalProps) {
  const [eventDate, setEventDate] = useState(
    event?.event_date || initialDate || new Date().toISOString().split("T")[0]
  );
  const [title, setTitle] = useState(event?.title || "");
  const [eventType, setEventType] = useState(event?.event_type || "shoot");
  const [description, setDescription] = useState(event?.description || "");
  const [startTime, setStartTime] = useState(event?.start_time || "");
  const [endTime, setEndTime] = useState(event?.end_time || "");

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleSubmit = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();

    const trimmedTitle = title.trim();
    if (trimmedTitle.length < 2 || trimmedTitle.length > 200) {
      setError("Title must be between 2 and 200 characters.");
      return;
    }

    if (!eventDate) {
      setError("Event date is required.");
      return;
    }

    if (startTime && endTime && endTime <= startTime) {
      setError("End time must be after start time.");
      return;
    }

    try {
      setSubmitting(true);
      setError(null);

      let saved: ClientCalendarEventItem;
      if (event) {
        saved = await calendarService.updateCalendarEvent(clientId, event.id, {
          event_date: eventDate,
          title: trimmedTitle,
          event_type: eventType,
          description: description.trim() || undefined,
          start_time: startTime || undefined,
          end_time: endTime || undefined,
        });
      } else {
        saved = await calendarService.createCalendarEvent(clientId, {
          event_date: eventDate,
          title: trimmedTitle,
          event_type: eventType,
          description: description.trim() || undefined,
          start_time: startTime || undefined,
          end_time: endTime || undefined,
        });
      }

      onSaved(saved);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Failed to save calendar event."
      );
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#292929]/50 backdrop-blur-xs p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget && !submitting) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="calendar-event-modal-title"
        className="w-full max-w-lg rounded-2xl bg-[#FFFFFF] p-6 shadow-xl border border-[#E7E2DA]"
      >
        <div className="flex items-center justify-between border-b border-[#E7E2DA] pb-4">
          <div>
            <h2
              id="calendar-event-modal-title"
              className="text-lg font-semibold text-[#292929]"
            >
              {event ? "Edit Calendar Event" : "Create Calendar Event"}
            </h2>
            <p className="mt-0.5 text-xs text-[#77716A]">
              {event
                ? "Update scheduled milestone or shoot details"
                : "Schedule a shoot, editing milestone, or campaign launch"}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="rounded-lg p-2 text-[#77716A] hover:bg-[#F3EFE8] hover:text-[#292929] transition cursor-pointer"
            aria-label="Close dialog"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          {/* Date & Event Type */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="event-date"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Date *
              </label>
              <input
                id="event-date"
                type="date"
                required
                value={eventDate}
                onChange={(e) => setEventDate(e.target.value)}
                disabled={submitting}
                className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
              />
            </div>

            <div>
              <label
                htmlFor="event-type"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Event Type *
              </label>
              <select
                id="event-type"
                value={eventType}
                onChange={(e) => setEventType(e.target.value)}
                disabled={submitting}
                className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] cursor-pointer"
              >
                <option value="shoot">Shoot (Photo / Video)</option>
                <option value="editing">Editing / Post-Production</option>
                <option value="video_uploaded">Video Uploaded / Published</option>
                <option value="campaign_launch">Campaign Launch</option>
                <option value="holiday">Holiday / Leave</option>
                <option value="other">Other Activity</option>
              </select>
            </div>
          </div>

          {/* Title */}
          <div>
            <label
              htmlFor="event-title"
              className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
            >
              Event Title *
            </label>
            <input
              id="event-title"
              type="text"
              required
              placeholder="e.g. Summer Promo Video Shoot"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              disabled={submitting}
              className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] placeholder:text-[#77716A]"
            />
          </div>

          {/* Description */}
          <div>
            <label
              htmlFor="event-description"
              className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
            >
              Description / Notes
            </label>
            <textarea
              id="event-description"
              rows={3}
              placeholder="Provide details about the shoot location, gear, or deliverables..."
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              disabled={submitting}
              className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B] placeholder:text-[#77716A]"
            />
          </div>

          {/* Times */}
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label
                htmlFor="start-time"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                Start Time (Optional)
              </label>
              <input
                id="start-time"
                type="time"
                value={startTime}
                onChange={(e) => setStartTime(e.target.value)}
                disabled={submitting}
                className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
              />
            </div>

            <div>
              <label
                htmlFor="end-time"
                className="mb-1 block text-xs font-semibold uppercase tracking-wider text-[#77716A]"
              >
                End Time (Optional)
              </label>
              <input
                id="end-time"
                type="time"
                value={endTime}
                onChange={(e) => setEndTime(e.target.value)}
                disabled={submitting}
                className="w-full rounded-lg border border-[#E7E2DA] bg-white px-3 py-2 text-sm text-[#292929] outline-none transition focus:border-[#B5090B] focus:ring-1 focus:ring-[#B5090B]"
              />
            </div>
          </div>

          {error && (
            <p className="rounded-lg border border-[#B5090B]/30 bg-[#B5090B]/10 p-3 text-xs text-[#B5090B]">
              {error}
            </p>
          )}

          <div className="flex justify-end gap-3 border-t border-[#E7E2DA] pt-4">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="rounded-lg border border-[#E7E2DA] bg-white px-4 py-2 text-sm font-medium text-[#292929] hover:bg-[#F3EFE8] transition cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="rounded-lg bg-[#B5090B] px-5 py-2 text-sm font-semibold text-white shadow-xs hover:bg-[#960709] disabled:opacity-60 transition cursor-pointer"
            >
              {submitting ? "Saving..." : event ? "Save Changes" : "Create Event"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
