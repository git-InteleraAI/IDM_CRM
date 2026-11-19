/**
 * Dynamic IST-Based Client Greeting Utilities
 *
 * Implements Asia/Kolkata timezone greeting rules irrespective of browser timezone:
 * - 05:00–11:59 IST: Good Morning
 * - 12:00–16:59 IST: Good Afternoon
 * - 17:00–23:59 IST: Good Evening
 * - 00:00–04:59 IST: Welcome Back
 */

export type IstTimePeriod = "morning" | "afternoon" | "evening" | "night";

export interface IstGreetingInfo {
  greeting: string;
  salutation: string;
  timePeriod: IstTimePeriod;
  hoursIST: number;
  minutesIST: number;
}

/**
 * Extracts current hours and minutes in the Asia/Kolkata timezone for a given date.
 */
export function getIstTime(date: Date = new Date()): { hours: number; minutes: number } {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Kolkata",
    hour: "numeric",
    minute: "numeric",
    hour12: false,
  });

  const parts = formatter.formatToParts(date);
  let hours = 0;
  let minutes = 0;

  for (const part of parts) {
    if (part.type === "hour") {
      hours = parseInt(part.value, 10);
      if (hours === 24) hours = 0; // Handle midnight format variations
    } else if (part.type === "minute") {
      minutes = parseInt(part.value, 10);
    }
  }

  return { hours, minutes };
}

/**
 * Resolves the greeting salutation according to IST hours.
 */
export function resolveSalutation(hoursIST: number): { salutation: string; timePeriod: IstTimePeriod } {
  if (hoursIST >= 5 && hoursIST < 12) {
    return { salutation: "Good Morning", timePeriod: "morning" };
  }
  if (hoursIST >= 12 && hoursIST < 17) {
    return { salutation: "Good Afternoon", timePeriod: "afternoon" };
  }
  if (hoursIST >= 17 && hoursIST <= 23) {
    return { salutation: "Good Evening", timePeriod: "evening" };
  }
  // 00:00 - 04:59
  return { salutation: "Welcome Back", timePeriod: "night" };
}

/**
 * Formats a full personalized greeting with the client's actual name.
 * e.g., "Good Afternoon, Manu 👋" or "Good Afternoon 👋" if no name provided.
 */
export function getIstGreeting(clientName?: string | null, date: Date = new Date()): IstGreetingInfo {
  const { hours, minutes } = getIstTime(date);
  const { salutation, timePeriod } = resolveSalutation(hours);

  const trimmedName = clientName ? clientName.trim() : "";
  // Extract first name if multi-word name
  const firstName = trimmedName ? trimmedName.split(/\s+/)[0] : "";

  const greeting = firstName ? `${salutation}, ${firstName} 👋` : `${salutation} 👋`;

  return {
    greeting,
    salutation,
    timePeriod,
    hoursIST: hours,
    minutesIST: minutes,
  };
}

/**
 * Computes the milliseconds remaining until the next IST greeting boundary:
 * Boundaries: 05:00, 12:00, 17:00, 00:00 (midnight) IST.
 */
export function getMsUntilNextIstBoundary(date: Date = new Date()): number {
  const { hours, minutes } = getIstTime(date);

  // Determine next boundary hour
  let nextBoundaryHour: number;
  if (hours < 5) {
    nextBoundaryHour = 5;
  } else if (hours < 12) {
    nextBoundaryHour = 12;
  } else if (hours < 17) {
    nextBoundaryHour = 17;
  } else {
    // next boundary is 00:00 (midnight next day)
    nextBoundaryHour = 24;
  }

  const hoursDiff = nextBoundaryHour - hours;
  const minutesDiff = -minutes; // subtract elapsed minutes in current hour
  const totalMinutesUntil = hoursDiff * 60 + minutesDiff;

  // Add 1-second buffer to guarantee crossing into the next period
  return Math.max(1000, totalMinutesUntil * 60 * 1000 + 1000);
}
