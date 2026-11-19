import { useEffect, useMemo, useState } from "react";
import { clientPortalService } from "../services/clientPortal.service";
import type { ClientCalendarEventItem } from "../types/clientPortal.types";
import {
  formatISODate,
  formatTimeRange,
  getMonthDays,
  getEventTypeBadge,
} from "../../calendar/utils/calendar.utils";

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

const WEEKDAY_NAMES = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
];

const WEEKDAY_HEADERS = ["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"];

export function CalendarTab() {
  const [events, setEvents] = useState<ClientCalendarEventItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Month navigation: year and 0-indexed month
  const today = useMemo(() => new Date(), []);
  const [currentYear, setCurrentYear] = useState(today.getFullYear());
  const [currentMonth, setCurrentMonth] = useState(today.getMonth());

  // Selected date (string "YYYY-MM-DD")
  const [selectedDateStr, setSelectedDateStr] = useState<string>(
    formatISODate(today)
  );

  const fetchEvents = async () => {
    try {
      setLoading(true);
      setError(null);
      const data = await clientPortalService.getClientCalendarEvents();
      setEvents(data);
    } catch (err) {
      console.error("Failed to load client calendar:", err);
      setError(
        err instanceof Error ? err.message : "Failed to load calendar events."
      );
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const timer = setTimeout(() => {
      void fetchEvents();
    }, 0);
    return () => clearTimeout(timer);
  }, []);

  // Map events by dateString
  const eventsByDate = useMemo(() => {
    const map = new Map<string, ClientCalendarEventItem[]>();
    for (const ev of events) {
      const existing = map.get(ev.event_date) || [];
      existing.push(ev);
      map.set(ev.event_date, existing);
    }
    return map;
  }, [events]);

  // Selected date components
  const selectedDateObj = useMemo(() => {
    const [y, m, d] = selectedDateStr.split("-").map(Number);
    return new Date(y, m - 1, d);
  }, [selectedDateStr]);

  const selectedDayNumber = selectedDateObj.getDate();
  const selectedWeekdayName = WEEKDAY_NAMES[selectedDateObj.getDay()];

  // Events for selected date
  const selectedDateEvents = useMemo(() => {
    return eventsByDate.get(selectedDateStr) || [];
  }, [eventsByDate, selectedDateStr]);

  // Month grid days
  const monthDays = useMemo(() => {
    return getMonthDays(currentYear, currentMonth);
  }, [currentYear, currentMonth]);

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear((y) => y - 1);
    } else {
      setCurrentMonth((m) => m - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear((y) => y + 1);
    } else {
      setCurrentMonth((m) => m + 1);
    }
  };

  return (
    <div className="flex flex-col items-center justify-center p-2 sm:p-4">
      {/* 800 x 600 Target Two-Panel Container */}
      <div className="w-full max-w-[800px] min-h-[580px] rounded-3xl bg-white shadow-xl border border-slate-100 overflow-hidden flex flex-col md:flex-row">
        
        {/* LEFT PANEL – Selected Date & Events (Pink/Rose Background) */}
        <div className="w-full md:w-[320px] bg-gradient-to-br from-rose-500 via-rose-500 to-pink-600 text-white p-6 sm:p-7 flex flex-col justify-between shrink-0">
          <div>
            {/* Selected Date Large Display */}
            <div className="flex items-baseline gap-3">
              <span className="text-6xl sm:text-7xl font-extrabold tracking-tight tabular-nums">
                {selectedDayNumber}
              </span>
              <div className="flex flex-col">
                <span className="text-lg font-bold uppercase tracking-wider text-rose-100">
                  {selectedWeekdayName}
                </span>
                <span className="text-xs text-rose-200">
                  {MONTH_NAMES[selectedDateObj.getMonth()]} {selectedDateObj.getFullYear()}
                </span>
              </div>
            </div>

            {/* Upcoming Events Heading */}
            <div className="mt-8 mb-4 border-b border-rose-400/50 pb-2 flex items-center justify-between">
              <h3 className="text-xs font-bold uppercase tracking-widest text-rose-100">
                Upcoming Events
              </h3>
              {selectedDateEvents.length > 0 && (
                <span className="rounded-full bg-white/20 px-2 py-0.5 text-2xs font-bold text-white">
                  {selectedDateEvents.length}
                </span>
              )}
            </div>

            {/* Event List for Selected Date */}
            <div className="space-y-3 max-h-[340px] overflow-y-auto pr-1">
              {loading ? (
                <div className="py-8 text-center text-xs text-rose-200 animate-pulse">
                  Loading schedule...
                </div>
              ) : selectedDateEvents.length === 0 ? (
                <div className="py-10 text-center">
                  <div className="inline-flex h-10 w-10 items-center justify-center rounded-full bg-white/10 text-rose-100 mb-2">
                    ✓
                  </div>
                  <p className="text-xs text-rose-100 font-medium">
                    No scheduled events for this date.
                  </p>
                  <p className="mt-1 text-2xs text-rose-200">
                    Select a date with an indicator dot to view scheduled activities.
                  </p>
                </div>
              ) : (
                selectedDateEvents.map((ev) => {
                  const badge = getEventTypeBadge(ev.event_type);
                  const timeRange = formatTimeRange(ev.start_time, ev.end_time);

                  return (
                    <div
                      key={ev.id}
                      className="rounded-xl bg-white/15 backdrop-blur-xs p-3 text-left transition hover:bg-white/20 border border-white/10"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold text-white line-clamp-1">
                          {ev.title}
                        </span>
                        <span className="rounded-md bg-white text-rose-600 px-1.5 py-0.5 text-2xs font-extrabold uppercase shrink-0">
                          {badge.label}
                        </span>
                      </div>

                      {timeRange && (
                        <p className="mt-1 text-2xs text-rose-100 font-medium">
                          🕒 {timeRange}
                        </p>
                      )}

                      {ev.description && (
                        <p className="mt-1.5 text-2xs text-rose-50 line-clamp-2 leading-relaxed">
                          {ev.description}
                        </p>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </div>

          {/* Bottom helper */}
          <div className="pt-4 border-t border-rose-400/40 text-2xs text-rose-200 flex items-center justify-between">
            <span>IntelEra DM Portal</span>
            <span>Read-Only View</span>
          </div>
        </div>

        {/* RIGHT PANEL – Monthly Calendar (White Background) */}
        <div className="flex-1 bg-white p-6 sm:p-7 flex flex-col justify-between">
          <div>
            {/* Month & Year Header with Navigation */}
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xl sm:text-2xl font-black text-slate-800 tracking-tight">
                {MONTH_NAMES[currentMonth]} {currentYear}
              </h2>

              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={handlePrevMonth}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                  aria-label="Previous Month"
                >
                  ◀
                </button>
                <button
                  type="button"
                  onClick={handleNextMonth}
                  className="h-8 w-8 rounded-lg flex items-center justify-center text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition"
                  aria-label="Next Month"
                >
                  ▶
                </button>
              </div>
            </div>

            {/* Error banner if load failed */}
            {error && (
              <div className="mb-4 rounded-lg bg-rose-50 p-2 text-xs text-rose-600">
                {error}
              </div>
            )}

            {/* Weekday Headers Grid */}
            <div className="grid grid-cols-7 gap-1 text-center mb-2">
              {WEEKDAY_HEADERS.map((w, idx) => (
                <div
                  key={w}
                  className={`text-2xs font-extrabold tracking-wider py-1 ${
                    idx === 0 ? "text-rose-500" : "text-slate-400"
                  }`}
                >
                  {w}
                </div>
              ))}
            </div>

            {/* Calendar Days Grid */}
            <div className="grid grid-cols-7 gap-1 text-center">
              {monthDays.map((d, index) => {
                const isSelected = d.dateString === selectedDateStr;
                const hasEvents = (eventsByDate.get(d.dateString)?.length ?? 0) > 0;

                return (
                  <button
                    key={`${d.dateString}-${index}`}
                    type="button"
                    onClick={() => setSelectedDateStr(d.dateString)}
                    className={`relative h-11 w-full rounded-xl flex flex-col items-center justify-center transition cursor-pointer select-none ${
                      isSelected
                        ? "bg-rose-500 text-white font-bold shadow-md shadow-rose-200 scale-105 z-10"
                        : d.isCurrentMonth
                        ? d.isSunday
                          ? "text-rose-500 font-semibold hover:bg-rose-50"
                          : "text-slate-700 font-medium hover:bg-slate-50"
                        : "text-slate-300 hover:bg-slate-50/50"
                    }`}
                  >
                    <span className="text-xs sm:text-sm tabular-nums">
                      {d.dayNumber}
                    </span>

                    {/* Event Indicator Dot */}
                    {hasEvents && (
                      <span
                        className={`h-1.5 w-1.5 rounded-full mt-0.5 ${
                          isSelected
                            ? "bg-white"
                            : "bg-rose-500"
                        }`}
                      />
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Quick Legend at bottom */}
          <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-2xs text-slate-400">
            <div className="flex items-center gap-3">
              <span className="flex items-center gap-1.5">
                <span className="h-2 w-2 rounded-full bg-rose-500" /> Event Scheduled
              </span>
              <span className="flex items-center gap-1.5">
                <span className="text-rose-500 font-bold">SUN</span> Sunday
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setCurrentYear(today.getFullYear());
                setCurrentMonth(today.getMonth());
                setSelectedDateStr(formatISODate(today));
              }}
              className="font-bold text-rose-600 hover:underline"
            >
              Today
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
