import test from "node:test";
import assert from "node:assert/strict";
import {
  getIstGreeting,
  getIstTime,
  getMsUntilNextIstBoundary,
  resolveSalutation,
} from "../utils/istGreeting.utils.ts";

// ============================================================================
// 1. TIMEZONE & TIME EXTRACTION TESTS (Asia/Kolkata)
// ============================================================================

test("UNIT: getIstTime extracts accurate IST hours and minutes regardless of local timezone", () => {
  // 2026-11-17T00:00:00Z (UTC midnight) -> 05:30 IST (+5h30m)
  const d1 = new Date("2026-11-17T00:00:00.000Z");
  const ist1 = getIstTime(d1);
  assert.strictEqual(ist1.hours, 5);
  assert.strictEqual(ist1.minutes, 30);

  // 2026-11-17T06:30:00Z -> 12:00 IST
  const d2 = new Date("2026-11-17T06:30:00.000Z");
  const ist2 = getIstTime(d2);
  assert.strictEqual(ist2.hours, 12);
  assert.strictEqual(ist2.minutes, 0);

  // 2026-11-17T11:30:00Z -> 17:00 IST
  const d3 = new Date("2026-11-17T11:30:00.000Z");
  const ist3 = getIstTime(d3);
  assert.strictEqual(ist3.hours, 17);
  assert.strictEqual(ist3.minutes, 0);

  // 2026-11-17T18:30:00Z -> 00:00 IST (next calendar day in IST)
  const d4 = new Date("2026-11-17T18:30:00.000Z");
  const ist4 = getIstTime(d4);
  assert.strictEqual(ist4.hours, 0);
  assert.strictEqual(ist4.minutes, 0);
});

// ============================================================================
// 2. GREETING RULES ACROSS ALL 4 IST PERIODS
// ============================================================================

test("UNIT: resolveSalutation returns Good Morning for 05:00 - 11:59 IST", () => {
  // 05:00
  const r1 = resolveSalutation(5);
  assert.strictEqual(r1.salutation, "Good Morning");
  assert.strictEqual(r1.timePeriod, "morning");

  // 08:30
  const r2 = resolveSalutation(8);
  assert.strictEqual(r2.salutation, "Good Morning");

  // 11:59
  const r3 = resolveSalutation(11);
  assert.strictEqual(r3.salutation, "Good Morning");
});

test("UNIT: resolveSalutation returns Good Afternoon for 12:00 - 16:59 IST", () => {
  // 12:00
  const r1 = resolveSalutation(12);
  assert.strictEqual(r1.salutation, "Good Afternoon");
  assert.strictEqual(r1.timePeriod, "afternoon");

  // 14:30
  const r2 = resolveSalutation(14);
  assert.strictEqual(r2.salutation, "Good Afternoon");

  // 16:59
  const r3 = resolveSalutation(16);
  assert.strictEqual(r3.salutation, "Good Afternoon");
});

test("UNIT: resolveSalutation returns Good Evening for 17:00 - 23:59 IST", () => {
  // 17:00
  const r1 = resolveSalutation(17);
  assert.strictEqual(r1.salutation, "Good Evening");
  assert.strictEqual(r1.timePeriod, "evening");

  // 20:00
  const r2 = resolveSalutation(20);
  assert.strictEqual(r2.salutation, "Good Evening");

  // 23:59
  const r3 = resolveSalutation(23);
  assert.strictEqual(r3.salutation, "Good Evening");
});

test("UNIT: resolveSalutation returns Welcome Back for 00:00 - 04:59 IST", () => {
  // 00:00
  const r1 = resolveSalutation(0);
  assert.strictEqual(r1.salutation, "Welcome Back");
  assert.strictEqual(r1.timePeriod, "night");

  // 02:30
  const r2 = resolveSalutation(2);
  assert.strictEqual(r2.salutation, "Welcome Back");

  // 04:59
  const r3 = resolveSalutation(4);
  assert.strictEqual(r3.salutation, "Welcome Back");
});

// ============================================================================
// 3. PERSONALIZED GREETING FORMATTING
// ============================================================================

test("UNIT: getIstGreeting personalizes with client actual first name", () => {
  // 07:00 IST (Good Morning)
  const morningDate = new Date("2026-11-17T01:30:00.000Z");
  const g1 = getIstGreeting("Manu Mansoor", morningDate);
  assert.strictEqual(g1.greeting, "Good Morning, Manu 👋");
  assert.strictEqual(g1.salutation, "Good Morning");
  assert.strictEqual(g1.timePeriod, "morning");

  // 13:00 IST (Good Afternoon)
  const afternoonDate = new Date("2026-11-17T07:30:00.000Z");
  const g2 = getIstGreeting("OneHome Designs", afternoonDate);
  assert.strictEqual(g2.greeting, "Good Afternoon, OneHome 👋");

  // 19:00 IST (Good Evening)
  const eveningDate = new Date("2026-11-17T13:30:00.000Z");
  const g3 = getIstGreeting("AllDone", eveningDate);
  assert.strictEqual(g3.greeting, "Good Evening, AllDone 👋");

  // 02:00 IST (Welcome Back)
  const nightDate = new Date("2026-11-17T20:30:00.000Z");
  const g4 = getIstGreeting("PerfectMess", nightDate);
  assert.strictEqual(g4.greeting, "Welcome Back, PerfectMess 👋");

  // Without name: fallback cleanly
  const g5 = getIstGreeting(null, morningDate);
  assert.strictEqual(g5.greeting, "Good Morning 👋");
});

// ============================================================================
// 4. BOUNDARY REFRESH CALCULATIONS
// ============================================================================

test("UNIT: getMsUntilNextIstBoundary computes positive interval to next boundary", () => {
  // At 10:00 IST, next boundary is 12:00 IST (2 hours = 7,200,000 ms + buffer)
  const d = new Date("2026-11-17T04:30:00.000Z"); // 10:00 IST
  const ms = getMsUntilNextIstBoundary(d);
  assert.ok(ms > 0);
  assert.ok(ms <= 2 * 60 * 60 * 1000 + 2000);
});
