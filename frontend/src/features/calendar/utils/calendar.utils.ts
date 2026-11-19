export interface CalendarDay {
  date: Date;
  dateString: string; // "YYYY-MM-DD"
  dayNumber: number;
  isCurrentMonth: boolean;
  isToday: boolean;
  isSunday: boolean;
}

export function formatISODate(d: Date): string {
  const year = d.getFullYear();
  const month = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

export function parseISODate(str: string): Date {
  const [y, m, d] = str.split("-").map(Number);
  return new Date(y, m - 1, d);
}

export function getMonthDays(year: number, month: number): CalendarDay[] {
  // month: 0-indexed (0 = Jan, 11 = Dec)
  const todayStr = formatISODate(new Date());

  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);

  const startDayOfWeek = firstDay.getDay(); // 0 = Sun, 1 = Mon ...
  const daysInMonth = lastDay.getDate();

  const days: CalendarDay[] = [];

  // Previous month padding
  const prevMonthLastDay = new Date(year, month, 0).getDate();
  for (let i = startDayOfWeek - 1; i >= 0; i--) {
    const d = new Date(year, month - 1, prevMonthLastDay - i);
    const dateStr = formatISODate(d);
    days.push({
      date: d,
      dateString: dateStr,
      dayNumber: d.getDate(),
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
      isSunday: d.getDay() === 0,
    });
  }

  // Current month days
  for (let i = 1; i <= daysInMonth; i++) {
    const d = new Date(year, month, i);
    const dateStr = formatISODate(d);
    days.push({
      date: d,
      dateString: dateStr,
      dayNumber: i,
      isCurrentMonth: true,
      isToday: dateStr === todayStr,
      isSunday: d.getDay() === 0,
    });
  }

  // Next month padding to fill grid (total 35 or 42 cells)
  const remaining = (7 - (days.length % 7)) % 7;
  for (let i = 1; i <= remaining; i++) {
    const d = new Date(year, month + 1, i);
    const dateStr = formatISODate(d);
    days.push({
      date: d,
      dateString: dateStr,
      dayNumber: i,
      isCurrentMonth: false,
      isToday: dateStr === todayStr,
      isSunday: d.getDay() === 0,
    });
  }

  return days;
}

export function formatTimeRange(start?: string | null, end?: string | null): string | null {
  if (!start && !end) return null;
  const formatT = (t: string) => {
    const [h, m] = t.split(":");
    const hour = parseInt(h, 10);
    const ampm = hour >= 12 ? "PM" : "AM";
    const h12 = hour % 12 || 12;
    return `${h12}:${m} ${ampm}`;
  };

  if (start && end) return `${formatT(start)} – ${formatT(end)}`;
  if (start) return `Starts at ${formatT(start)}`;
  return `Ends at ${formatT(end!)}`;
}

export function getEventTypeBadge(eventType?: string): {
  label: string;
  badgeClass: string;
} {
  switch (eventType) {
    case "shoot":
      return {
        label: "Shoot",
        badgeClass: "bg-rose-100 text-rose-700 border-rose-200",
      };
    case "editing":
      return {
        label: "Editing",
        badgeClass: "bg-amber-100 text-amber-700 border-amber-200",
      };
    case "video_uploaded":
      return {
        label: "Uploaded",
        badgeClass: "bg-emerald-100 text-emerald-700 border-emerald-200",
      };
    case "campaign_launch":
      return {
        label: "Campaign Launch",
        badgeClass: "bg-purple-100 text-purple-700 border-purple-200",
      };
    case "holiday":
      return {
        label: "Holiday",
        badgeClass: "bg-sky-100 text-sky-700 border-sky-200",
      };
    default:
      return {
        label: "Event",
        badgeClass: "bg-slate-100 text-slate-700 border-slate-200",
      };
  }
}
