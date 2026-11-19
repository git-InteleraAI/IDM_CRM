import React, { useEffect, useMemo, useState } from "react";
import type { ClientCalendarEventItem } from "../types/clientPortal.types.ts";
import {
  formatISODate,
  formatTimeRange,
  getMonthDays,
} from "../../calendar/utils/calendar.utils.ts";

interface ClientCalendarModalProps {
  isOpen: boolean;
  onClose: () => void;
  events: ClientCalendarEventItem[];
  loading?: boolean;
  initialYear?: number;
  initialMonth?: number;
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

const WEEKDAY_NAMES_FULL = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const WEEKDAY_NAMES_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

/**
 * Event category styling palette aligned with IDM CRM reference specifications:
 * Shoot:           #FCE8EC (bg), #A12B48 (text), #F7C5D0 (border)
 * Editing:         #FFF1D8 (bg), #95600D (text), #FFE0A8 (border)
 * Video Uploaded:  #E2F4EA (bg), #18734D (text), #BDE7D1 (border)
 * Campaign Launch: #E7EEFC (bg), #315BA4 (text), #C6D8F8 (border)
 * Holiday:         #F0EAF8 (bg), #69469A (text), #DDCFF0 (border)
 * Other:           #ECEFF3 (bg), #475569 (text), #D5DCE5 (border)
 */
interface EventCategoryStyle {
  label: string;
  bg: string;
  text: string;
  border: string;
  dot: string;
}

function getEventCategoryStyle(eventType?: string | null): EventCategoryStyle {
  const normalized = (eventType || "").trim().toLowerCase().replace(/[\s-]+/g, "_");

  switch (normalized) {
    case "shoot":
      return {
        label: "Shoot",
        bg: "#FCE8EC",
        text: "#A12B48",
        border: "#F7C5D0",
        dot: "#A12B48",
      };
    case "editing":
      return {
        label: "Editing",
        bg: "#FFF1D8",
        text: "#95600D",
        border: "#FFE0A8",
        dot: "#95600D",
      };
    case "video_uploaded":
    case "uploaded":
    case "upload":
      return {
        label: "Uploaded",
        bg: "#E2F4EA",
        text: "#18734D",
        border: "#BDE7D1",
        dot: "#18734D",
      };
    case "campaign_launch":
    case "launch":
      return {
        label: "Campaign Launch",
        bg: "#E7EEFC",
        text: "#315BA4",
        border: "#C6D8F8",
        dot: "#315BA4",
      };
    case "holiday":
      return {
        label: "Holiday",
        bg: "#F0EAF8",
        text: "#69469A",
        border: "#DDCFF0",
        dot: "#69469A",
      };
    default:
      return {
        label: "Event",
        bg: "#ECEFF3",
        text: "#475569",
        border: "#D5DCE5",
        dot: "#475569",
      };
  }
}

function formatFullDisplayDate(dateStr: string): string {
  try {
    const [y, m, d] = dateStr.split("-").map(Number);
    const dateObj = new Date(y, m - 1, d);
    return dateObj.toLocaleDateString("en-US", {
      weekday: "long",
      day: "numeric",
      month: "long",
      year: "numeric",
    });
  } catch {
    return dateStr;
  }
}

function findDatePosition(
  weeks: ReturnType<typeof getMonthDays>[],
  dateStr: string | null
): { weekIndex: number; colIndex: number } | null {
  if (!dateStr) return null;
  for (let w = 0; w < weeks.length; w++) {
    const col = weeks[w].findIndex((d) => d.dateString === dateStr);
    if (col !== -1) {
      return { weekIndex: w, colIndex: col };
    }
  }
  return null;
}

export const ClientCalendarModal: React.FC<ClientCalendarModalProps> = ({
  isOpen,
  onClose,
  events,
  loading = false,
  initialYear,
  initialMonth,
}) => {
  const today = useMemo(() => new Date(), []);
  const todayStr = useMemo(() => formatISODate(today), [today]);

  const [currentYear, setCurrentYear] = useState(() => initialYear ?? today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(() => initialMonth ?? today.getMonth());

  // Interactive Hover Expansion / Active Date state
  const [activeExpandedDate, setActiveExpandedDate] = useState<string | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState(false);

  // Date selection state for the full event-details popover/dialog
  const [selectedDateForDetails, setSelectedDateForDetails] = useState<string | null>(null);

  // Detect touch devices for tap-to-expand support
  useEffect(() => {
    const handleTouch = () => setIsTouchDevice(true);
    window.addEventListener("touchstart", handleTouch, { once: true });
    return () => window.removeEventListener("touchstart", handleTouch);
  }, []);

  // Lock background page scrolling when modal is open and restore when closed
  useEffect(() => {
    if (!isOpen) return;

    const originalBodyOverflow = document.body.style.overflow;
    const originalHtmlOverflow = document.documentElement.style.overflow;

    document.body.style.overflow = "hidden";
    document.documentElement.style.overflow = "hidden";

    return () => {
      document.body.style.overflow = originalBodyOverflow;
      document.documentElement.style.overflow = originalHtmlOverflow;
    };
  }, [isOpen]);

  // Track viewport dimensions to dynamically calculate available grid and modal heights
  const [viewport, setViewport] = useState(() => ({
    width: typeof window !== "undefined" ? window.innerWidth : 1280,
    height: typeof window !== "undefined" ? window.innerHeight : 800,
  }));

  useEffect(() => {
    if (!isOpen) return;

    const updateSize = () => {
      setViewport({
        width: window.innerWidth,
        height: window.innerHeight,
      });
    };

    updateSize();
    window.addEventListener("resize", updateSize);
    return () => window.removeEventListener("resize", updateSize);
  }, [isOpen]);

  // Close modal or date popover or collapse hover expansion on Escape key
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        if (selectedDateForDetails) {
          setSelectedDateForDetails(null);
        } else if (activeExpandedDate) {
          setActiveExpandedDate(null);
        } else {
          onClose();
        }
      }
    };

    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, selectedDateForDetails, activeExpandedDate, onClose]);

  // Group events by YYYY-MM-DD
  const eventsByDate = useMemo(() => {
    const map = new Map<string, ClientCalendarEventItem[]>();
    for (const ev of events) {
      if (!ev.event_date) continue;
      const dateKey = ev.event_date.slice(0, 10);
      const existing = map.get(dateKey) || [];
      existing.push(ev);
      map.set(dateKey, existing);
    }
    return map;
  }, [events]);

  const monthDays = useMemo(() => {
    return getMonthDays(currentYear, currentMonth);
  }, [currentYear, currentMonth]);

  // Group days into 7-day weeks for neighbour-aware per-row reflow
  const weeks = useMemo(() => {
    const res: (typeof monthDays)[] = [];
    for (let i = 0; i < monthDays.length; i += 7) {
      res.push(monthDays.slice(i, i + 7));
    }
    return res;
  }, [monthDays]);

  // Dynamic row count (4, 5, or 6 weeks)
  const rowCount = useMemo(() => {
    return weeks.length || 5;
  }, [weeks]);

  // Locate current expanded date in the calendar grid coordinates
  const expandedPos = findDatePosition(weeks, activeExpandedDate);

  // Responsive layout breakpoints based on current viewport
  const isCompactHeight = viewport.height < 780;
  const isVerySmallHeight = viewport.height < 680;
  const isMobileWidth = viewport.width < 640;

  // Calculate modal height strictly fitting inside the viewport without page scrollbars
  const outerMarginY = isVerySmallHeight ? 12 : isCompactHeight ? 20 : 32;
  const modalHeight = Math.max(
    Math.min(viewport.height - outerMarginY, 960),
    440
  );

  // Available height for calendar grid after accounting for header, weekday labels, footer and padding
  const nonGridOverhead = isCompactHeight ? 116 : 144;
  const availableGridHeight = Math.max(modalHeight - nonGridOverhead, 240);
  const calculatedRowHeight = Math.floor(availableGridHeight / rowCount);

  // Dynamic grid template rows providing vertical expansion for the hovered week
  // Neighbour rows shrink proportionally so the total height remains perfectly invariant.
  const dynamicGridTemplateRows = useMemo(() => {
    if (!expandedPos) {
      return `repeat(${rowCount}, minmax(0, 1fr))`;
    }

    const { weekIndex } = expandedPos;
    const delta = 0.24; // 24% vertical expansion
    const expandedWeight = 1.0 + delta;
    const weights = Array(rowCount).fill(1.0);
    weights[weekIndex] = expandedWeight;

    const hasPrev = weekIndex > 0;
    const hasNext = weekIndex < rowCount - 1;

    if (hasPrev && hasNext) {
      weights[weekIndex - 1] = 1.0 - delta / 2;
      weights[weekIndex + 1] = 1.0 - delta / 2;
    } else if (hasPrev) {
      weights[weekIndex - 1] = 1.0 - delta * 0.75;
      if (weekIndex > 1) {
        weights[weekIndex - 2] = 1.0 - delta * 0.25;
      }
    } else if (hasNext) {
      weights[weekIndex + 1] = 1.0 - delta * 0.75;
      if (weekIndex < rowCount - 2) {
        weights[weekIndex + 2] = 1.0 - delta * 0.25;
      }
    }

    return weights.map((w) => `${w.toFixed(4)}fr`).join(" ");
  }, [expandedPos, rowCount]);

  // Calculate horizontal flex weight for each cell in a week row
  const getCellFlex = (weekIndex: number, colIndex: number): number => {
    if (!expandedPos || expandedPos.weekIndex !== weekIndex) {
      return 1.0;
    }
    const { colIndex: targetCol } = expandedPos;
    if (colIndex === targetCol) {
      return 1.28; // 28% wider -> visual area ~1.28 * 1.24 = 1.58x
    }

    const delta = 0.28;
    const hasLeft = targetCol > 0;
    const hasRight = targetCol < 6;

    if (hasLeft && hasRight) {
      if (colIndex === targetCol - 1 || colIndex === targetCol + 1) {
        return 1.0 - delta / 2; // 0.86
      }
      return 1.0;
    } else if (hasLeft) {
      // Saturday expanded
      if (colIndex === targetCol - 1) return 1.0 - delta * 0.7; // 0.804
      if (colIndex === targetCol - 2) return 1.0 - delta * 0.3; // 0.916
      return 1.0;
    } else if (hasRight) {
      // Sunday expanded
      if (colIndex === targetCol + 1) return 1.0 - delta * 0.7; // 0.804
      if (colIndex === targetCol + 2) return 1.0 - delta * 0.3; // 0.916
      return 1.0;
    }
    return 1.0;
  };

  const handlePrevMonth = () => {
    setActiveExpandedDate(null);
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    setActiveExpandedDate(null);
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  const handleGoToToday = () => {
    setActiveExpandedDate(null);
    setCurrentYear(today.getFullYear());
    setCurrentMonth(today.getMonth());
  };

  // Events list for the date currently inspected in the details view
  const selectedDateEvents = useMemo(() => {
    if (!selectedDateForDetails) return [];
    return eventsByDate.get(selectedDateForDetails) || [];
  }, [selectedDateForDetails, eventsByDate]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-1.5 sm:p-2.5 md:p-4 backdrop-blur-xs overflow-hidden"
      role="dialog"
      aria-modal="true"
      aria-labelledby="calendar-modal-title"
    >
      <div
        className="relative flex w-full max-w-6xl flex-col rounded-2xl border border-slate-200 bg-white shadow-2xl overflow-hidden"
        style={{ height: `${modalHeight}px` }}
      >
        {/* ================================================================= */}
        {/* HEADER: Title, Navigation Controls, Today & Close Buttons         */}
        {/* ================================================================= */}
        <div
          className={`flex flex-wrap items-center justify-between border-b border-slate-100 bg-slate-50/80 shrink-0 ${
            isCompactHeight ? "px-3 py-2 sm:px-5 sm:py-2.5" : "px-4 py-3 sm:px-6 sm:py-3.5"
          }`}
        >
          <div className="flex items-center gap-2.5 sm:gap-3">
            <div
              className={`flex items-center justify-center rounded-xl bg-slate-900 text-white shadow-xs shrink-0 ${
                isCompactHeight ? "h-8 w-8" : "h-9 w-9 sm:h-10 sm:w-10"
              }`}
            >
              <svg
                className={isCompactHeight ? "h-4 w-4" : "h-4.5 w-4.5 sm:h-5 sm:w-5"}
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                />
              </svg>
            </div>
            <div>
              <h2
                id="calendar-modal-title"
                className={`font-bold text-slate-900 tracking-tight leading-tight ${
                  isCompactHeight ? "text-base sm:text-lg" : "text-base sm:text-xl lg:text-[22px]"
                }`}
              >
                Production & Delivery Schedule
              </h2>
              <p className="text-3xs sm:text-xs text-slate-500 hidden sm:block">
                Monthly calendar overview of production shoots, reviews, and uploads
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2">
            {/* Month & Year Navigator */}
            <div className="flex items-center rounded-xl border border-slate-200 bg-white shadow-2xs">
              <button
                type="button"
                onClick={handlePrevMonth}
                className="p-1 sm:p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 rounded-l-xl transition cursor-pointer"
                aria-label="Previous month"
                title="Previous month"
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
                    d="M15 19l-7-7 7-7"
                  />
                </svg>
              </button>

              <span
                className={`px-2 text-center font-bold text-slate-900 ${
                  isCompactHeight
                    ? "min-w-[120px] sm:min-w-[145px] text-xs sm:text-sm"
                    : "min-w-[130px] sm:min-w-[160px] text-sm sm:text-base"
                }`}
              >
                {MONTH_NAMES[currentMonth]} {currentYear}
              </span>

              <button
                type="button"
                onClick={handleNextMonth}
                className="p-1 sm:p-1.5 text-slate-600 hover:bg-slate-50 hover:text-slate-900 rounded-r-xl transition cursor-pointer"
                aria-label="Next month"
                title="Next month"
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
                    d="M9 5l7 7-7 7"
                  />
                </svg>
              </button>
            </div>

            {/* Today Button */}
            <button
              type="button"
              onClick={handleGoToToday}
              className={`rounded-xl border border-slate-200 bg-white font-semibold text-slate-700 shadow-2xs hover:bg-slate-50 hover:text-slate-900 transition cursor-pointer ${
                isCompactHeight ? "px-2 py-1 text-2xs" : "px-3 py-1.5 text-xs"
              }`}
            >
              Today
            </button>

            {/* Close Button */}
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl p-1 sm:p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer"
              aria-label="Close calendar"
            >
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
                  d="M6 18L18 6M6 6l12 12"
                />
              </svg>
            </button>
          </div>
        </div>

        {/* ================================================================= */}
        {/* CALENDAR BODY: Seven-Column Weekday Headers & Monthly Grid         */}
        {/* ================================================================= */}
        <div
          className={`flex-1 min-h-0 overflow-hidden flex flex-col ${
            isCompactHeight ? "p-2 sm:p-2.5" : "p-2.5 sm:p-3.5 lg:p-4"
          }`}
        >
          {loading ? (
            <div className="flex h-full items-center justify-center">
              <div className="flex flex-col items-center gap-2">
                <div className="h-7 w-7 animate-spin rounded-full border-2 border-slate-900 border-t-transparent" />
                <p className="text-xs font-medium text-slate-500">Loading scheduled events...</p>
              </div>
            </div>
          ) : (
            <div className="w-full flex-1 min-h-0 flex flex-col overflow-hidden">
              {/* Seven Weekday Column Headers */}
              <div
                className={`grid grid-cols-7 gap-1 text-center shrink-0 border-b border-slate-100 ${
                  isCompactHeight ? "pb-1 text-3xs sm:text-2xs" : "pb-1.5 sm:pb-2 text-2xs sm:text-xs"
                }`}
              >
                {WEEKDAY_NAMES_FULL.map((fullDay, idx) => {
                  const shortDay = WEEKDAY_NAMES_SHORT[idx];
                  const isSunday = idx === 0;
                  return (
                    <div
                      key={fullDay}
                      className={`font-bold uppercase tracking-wider ${
                        isSunday ? "text-rose-600" : "text-slate-500"
                      }`}
                    >
                      <span className="hidden sm:inline">{fullDay}</span>
                      <span className="inline sm:hidden">{shortDay}</span>
                    </div>
                  );
                })}
              </div>

              {/* Monthly Grid with Adaptive Event Cards, Week Rows & Neighbour-Aware Hover Expansion */}
              <div
                className="pt-1 flex-1 min-h-0 w-full overflow-hidden flex flex-col gap-1 sm:gap-1.5"
                style={{
                  display: "grid",
                  gridTemplateRows: dynamicGridTemplateRows,
                  transition: "grid-template-rows 280ms cubic-bezier(0.16, 1, 0.3, 1)",
                }}
                onMouseLeave={() => {
                  if (!isTouchDevice) {
                    setActiveExpandedDate(null);
                  }
                }}
              >
                {weeks.map((week, weekIndex) => (
                  <div
                    key={`week-row-${weekIndex}`}
                    className="w-full h-full min-h-0 flex gap-1 sm:gap-1.5 overflow-visible"
                  >
                    {week.map((day, colIndex) => {
                      const dayEvents = eventsByDate.get(day.dateString) || [];
                      const isToday = day.dateString === todayStr;
                      const eventCount = dayEvents.length;
                      const isThisCellExpanded = activeExpandedDate === day.dateString;
                      const cellFlex = getCellFlex(weekIndex, colIndex);

                      // Adaptive presentation determination:
                      // Comfort view: 1 or 2 events on this date (or up to 3 when expanded)
                      // Compact view: 3 or more events
                      const isComfortView =
                        eventCount > 0 && eventCount <= (isThisCellExpanded ? 3 : 2);
                      const isCompactView =
                        eventCount >= (isThisCellExpanded ? 4 : 3);

                      // Dynamic capacity per cell based on calculated row height & expansion state
                      const maxVisibleEvents = isThisCellExpanded
                        ? Math.min(eventCount, 3)
                        : calculatedRowHeight < 85
                        ? 1
                        : 2;
                      const visibleEvents = dayEvents.slice(0, maxVisibleEvents);
                      const overflowCount = eventCount - maxVisibleEvents;

                      // Show description preview on Comfort cards when row height is ample OR when cell is expanded
                      const showDescriptionPreview =
                        isThisCellExpanded ||
                        (calculatedRowHeight >= 115 && eventCount === 1);

                      return (
                        <div
                          key={day.dateString}
                          onMouseEnter={() => {
                            if (!isTouchDevice && eventCount > 0) {
                              setActiveExpandedDate(day.dateString);
                            }
                          }}
                          onClick={() => {
                            if (isTouchDevice && eventCount > 0) {
                              if (isThisCellExpanded) {
                                setSelectedDateForDetails(day.dateString);
                              } else {
                                setActiveExpandedDate(day.dateString);
                              }
                            }
                          }}
                          style={{
                            flex: `${cellFlex} 1 0%`,
                            transition:
                              "flex 280ms cubic-bezier(0.16, 1, 0.3, 1), box-shadow 280ms cubic-bezier(0.16, 1, 0.3, 1), border-color 280ms cubic-bezier(0.16, 1, 0.3, 1)",
                          }}
                          className={`min-h-0 h-full rounded-xl border p-1 sm:p-1.5 transition-colors flex flex-col justify-between relative overflow-hidden ${
                            isThisCellExpanded
                              ? "z-20 bg-white shadow-xl border-slate-900 ring-2 ring-slate-900/15"
                              : day.isCurrentMonth
                              ? isToday
                                ? "border-slate-900 bg-slate-50/70 ring-1 ring-slate-900/10"
                                : "border-slate-100 bg-white hover:border-slate-300"
                              : "border-transparent bg-slate-50/30 opacity-40"
                          }`}
                        >
                          {/* Date Header: Date Number + Category Dot / Count Indicator */}
                          <div className="flex items-center justify-between mb-0.5 sm:mb-1 shrink-0">
                            <span
                              className={`flex items-center justify-center rounded-full font-bold leading-none ${
                                isThisCellExpanded
                                  ? "h-5 w-5 sm:h-6 sm:w-6 text-xs scale-105 transition-transform"
                                  : calculatedRowHeight < 90
                                  ? "h-4.5 w-4.5 sm:h-5 sm:w-5 text-2xs"
                                  : "h-5 w-5 sm:h-6 sm:w-6 text-xs"
                              } ${
                                isToday
                                  ? "bg-slate-900 text-white shadow-xs"
                                  : day.isSunday
                                  ? "text-rose-600"
                                  : "text-slate-800"
                              }`}
                            >
                              {day.dayNumber}
                            </span>

                            {eventCount > 0 && (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedDateForDetails(day.dateString);
                                }}
                                className={`text-3xs font-bold transition cursor-pointer px-0.5 truncate ${
                                  isThisCellExpanded
                                    ? "text-slate-900 bg-slate-100 rounded px-1.5 py-0.5"
                                    : "text-slate-500 hover:text-slate-900 hover:underline"
                                }`}
                                title={`View all ${eventCount} event${eventCount === 1 ? "" : "s"} for this date`}
                              >
                                {isMobileWidth
                                  ? `${eventCount}`
                                  : `${eventCount} ${eventCount === 1 ? "event" : "events"}`}
                              </button>
                            )}
                          </div>

                          {/* Event Cards Section: Adaptive Comfort vs Compact presentation */}
                          <div className="flex-1 min-h-0 flex flex-col justify-start space-y-0.5 sm:space-y-1 overflow-hidden">
                            {isComfortView &&
                              visibleEvents.map((ev) => {
                                const style = getEventCategoryStyle(ev.event_type);
                                const timeStr = formatTimeRange(ev.start_time, ev.end_time);

                                return (
                                  <button
                                    key={ev.id}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedDateForDetails(day.dateString);
                                    }}
                                    style={{
                                      backgroundColor: style.bg,
                                      color: style.text,
                                      borderColor: style.border,
                                    }}
                                    className={`w-full text-left rounded-lg transition hover:brightness-95 active:scale-[0.99] cursor-pointer flex flex-col overflow-hidden shadow-2xs group ${
                                      isThisCellExpanded
                                        ? "p-1.5 sm:p-2 border"
                                        : "p-1 sm:p-1.5 border"
                                    }`}
                                  >
                                    {/* Event Header: Category Pill & Scheduled Time */}
                                    <div className="flex items-center justify-between gap-1 w-full text-3xs font-extrabold uppercase tracking-wider leading-none mb-0.5">
                                      <span className="truncate">{style.label}</span>
                                      {timeStr && (
                                        <span className="font-semibold shrink-0 opacity-80 text-[9px] sm:text-[10px]">
                                          {isThisCellExpanded ? `🕒 ${timeStr}` : timeStr}
                                        </span>
                                      )}
                                    </div>

                                    {/* Full Event Title */}
                                    <p
                                      className={`font-bold leading-tight text-inherit ${
                                        isThisCellExpanded
                                          ? "text-xs sm:text-[13px] line-clamp-2 sm:line-clamp-3"
                                          : "text-[10px] sm:text-[11px] line-clamp-1 sm:line-clamp-2"
                                      }`}
                                    >
                                      {ev.title}
                                    </p>

                                    {/* Optional Description Preview */}
                                    {showDescriptionPreview && ev.description && (
                                      <p
                                        className={`opacity-75 mt-0.5 leading-snug ${
                                          isThisCellExpanded
                                            ? "text-[10px] sm:text-[11px] line-clamp-2"
                                            : "text-[9px] sm:text-[10px] line-clamp-1"
                                        }`}
                                      >
                                        {ev.description}
                                      </p>
                                    )}
                                  </button>
                                );
                              })}

                            {isCompactView && (
                              <>
                                {visibleEvents.map((ev) => {
                                  const style = getEventCategoryStyle(ev.event_type);
                                  const timeStr = formatTimeRange(ev.start_time, ev.end_time);

                                  return (
                                    <button
                                      key={ev.id}
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setSelectedDateForDetails(day.dateString);
                                      }}
                                      style={{
                                        backgroundColor: style.bg,
                                        color: style.text,
                                        borderColor: style.border,
                                      }}
                                      className={`w-full text-left rounded-md border transition hover:brightness-95 active:scale-[0.99] cursor-pointer flex items-center justify-between gap-1 overflow-hidden ${
                                        isThisCellExpanded
                                          ? "px-2 py-1"
                                          : "px-1 sm:px-1.5 py-0.5 sm:py-1"
                                      }`}
                                    >
                                      <div className="flex items-center gap-1 sm:gap-1.5 min-w-0">
                                        <span
                                          className="h-1.5 w-1.5 rounded-full shrink-0"
                                          style={{ backgroundColor: style.dot }}
                                        />
                                        <span
                                          className={`font-semibold truncate leading-tight ${
                                            isThisCellExpanded
                                              ? "text-[11px] sm:text-xs"
                                              : "text-[10px] sm:text-[11px]"
                                          }`}
                                        >
                                          {ev.title}
                                        </span>
                                      </div>
                                      <span className="text-3xs font-bold uppercase shrink-0 opacity-80 hidden sm:inline">
                                        {isThisCellExpanded && timeStr ? timeStr : style.label}
                                      </span>
                                    </button>
                                  );
                                })}

                                {/* +N More Interactive Indicator */}
                                {overflowCount > 0 && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedDateForDetails(day.dateString);
                                    }}
                                    className="w-full text-left rounded-md border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 px-1 sm:px-1.5 py-0.5 text-3xs font-bold transition flex items-center justify-between cursor-pointer"
                                  >
                                    <span>+{overflowCount} more</span>
                                    <span className="text-slate-400">&rarr;</span>
                                  </button>
                                )}
                              </>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* ================================================================= */}
        {/* FOOTER: Categorical Legend & Close Action                         */}
        {/* ================================================================= */}
        <div
          className={`flex flex-wrap items-center justify-between border-t border-slate-100 bg-slate-50/80 shrink-0 ${
            isCompactHeight ? "px-3 py-1.5 sm:px-5 sm:py-2 text-3xs" : "px-4 py-2 sm:px-6 sm:py-2.5 text-2xs"
          } text-slate-600`}
        >
          <div className="flex flex-wrap items-center gap-1.5 sm:gap-3 text-3xs sm:text-2xs">
            <span className="font-bold text-slate-700 hidden sm:inline">Categories:</span>
            <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold border" style={{ backgroundColor: "#FCE8EC", color: "#A12B48", borderColor: "#F7C5D0" }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "#A12B48" }} /> Shoot
            </span>
            <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold border" style={{ backgroundColor: "#FFF1D8", color: "#95600D", borderColor: "#FFE0A8" }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "#95600D" }} /> Editing
            </span>
            <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold border" style={{ backgroundColor: "#E2F4EA", color: "#18734D", borderColor: "#BDE7D1" }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "#18734D" }} /> Video Uploaded
            </span>
            <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold border" style={{ backgroundColor: "#E7EEFC", color: "#315BA4", borderColor: "#C6D8F8" }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "#315BA4" }} /> Campaign Launch
            </span>
            <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold border" style={{ backgroundColor: "#F0EAF8", color: "#69469A", borderColor: "#DDCFF0" }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "#69469A" }} /> Holiday
            </span>
            <span className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold border" style={{ backgroundColor: "#ECEFF3", color: "#475569", borderColor: "#D5DCE5" }}>
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: "#475569" }} /> Other
            </span>
          </div>

          <button
            type="button"
            onClick={onClose}
            className={`rounded-xl bg-slate-900 font-semibold text-white shadow-2xs hover:bg-slate-800 transition cursor-pointer mt-1 sm:mt-0 ${
              isCompactHeight ? "px-3 py-1 text-2xs" : "px-4 py-1.5 text-xs"
            }`}
          >
            Close
          </button>
        </div>
      </div>

      {/* ===================================================================== */}
      {/* SECTION 5.C & 5.D: COMPLETE EVENT-DETAILS MODAL / POPOVER              */}
      {/* Displays full titles, times, and long descriptions without truncation  */}
      {/* ===================================================================== */}
      {selectedDateForDetails && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-slate-900/60 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-lg rounded-2xl border border-slate-200 bg-white p-5 sm:p-6 shadow-2xl flex flex-col max-h-[85vh] overflow-hidden">
            {/* Popover Header */}
            <div className="flex items-start justify-between border-b border-slate-100 pb-3 mb-4">
              <div>
                <h3 className="text-base sm:text-lg font-bold text-slate-900">
                  {formatFullDisplayDate(selectedDateForDetails)}
                </h3>
                <p className="text-2xs sm:text-xs text-slate-500 mt-0.5">
                  {selectedDateEvents.length} scheduled event{selectedDateEvents.length === 1 ? "" : "s"} for this date
                </p>
              </div>

              <button
                type="button"
                onClick={() => setSelectedDateForDetails(null)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-700 transition cursor-pointer"
                aria-label="Close date details"
              >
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
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            {/* Complete Events List */}
            <div className="flex-1 overflow-y-auto space-y-3 pr-1">
              {selectedDateEvents.length === 0 ? (
                <p className="py-8 text-center text-xs text-slate-500 italic">
                  No events scheduled on this date.
                </p>
              ) : (
                selectedDateEvents.map((ev) => {
                  const style = getEventCategoryStyle(ev.event_type);
                  const timeRange = formatTimeRange(ev.start_time, ev.end_time);

                  return (
                    <div
                      key={ev.id}
                      style={{
                        backgroundColor: style.bg,
                        borderColor: style.border,
                      }}
                      className="rounded-xl border p-3.5 flex flex-col gap-1.5 shadow-2xs"
                    >
                      {/* Event Type & Time */}
                      <div className="flex items-center justify-between gap-2">
                        <span
                          style={{
                            color: style.text,
                            borderColor: style.border,
                          }}
                          className="rounded-md border bg-white/70 px-2 py-0.5 text-3xs font-extrabold uppercase tracking-wider"
                        >
                          {style.label}
                        </span>

                        {timeRange && (
                          <span
                            style={{ color: style.text }}
                            className="text-xs font-semibold flex items-center gap-1"
                          >
                            <span>🕒</span> {timeRange}
                          </span>
                        )}
                      </div>

                      {/* Full Title (No Cutoff) */}
                      <h4
                        style={{ color: style.text }}
                        className="text-sm font-bold leading-snug break-words"
                      >
                        {ev.title}
                      </h4>

                      {/* Complete Description / Creative Notes */}
                      {ev.description && (
                        <div className="mt-1 pt-1.5 border-t border-black/5 text-xs text-slate-700 leading-relaxed break-words whitespace-pre-wrap">
                          {ev.description}
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {/* Popover Footer */}
            <div className="mt-4 pt-3 border-t border-slate-100 flex justify-end">
              <button
                type="button"
                onClick={() => setSelectedDateForDetails(null)}
                className="rounded-xl bg-slate-900 px-4 py-2 text-xs font-semibold text-white shadow-2xs hover:bg-slate-800 transition cursor-pointer"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
