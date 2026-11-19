import test from "node:test";
import assert from "node:assert/strict";
import { formatActivityDescription } from "../utils/activityFormatter.ts";

test("UNIT: formatActivityDescription translates technical workflow status into human-readable text", () => {
  assert.strictEqual(
    formatActivityDescription("Updated lead workflow_status: completed"),
    "Lead marked as Completed"
  );
  assert.strictEqual(
    formatActivityDescription("workflow_status: followed_up"),
    "Lead status changed to Followed Up"
  );
  assert.strictEqual(
    formatActivityDescription("workflow_status: pending"),
    "Lead status set to Pending"
  );
});

test("UNIT: formatActivityDescription translates lead responses and call dates", () => {
  assert.strictEqual(
    formatActivityDescription("response: converted"),
    "Lead successfully Converted"
  );
  assert.strictEqual(
    formatActivityDescription("response: interested"),
    "Lead marked as Interested"
  );
  assert.strictEqual(
    formatActivityDescription("Updated call_done_date to 2026-11-20"),
    "Call date recorded"
  );
  assert.strictEqual(
    formatActivityDescription("Added reminder for next week"),
    "Follow-up scheduled"
  );
});

test("UNIT: formatActivityDescription safely sanitizes unknown technical strings", () => {
  assert.strictEqual(formatActivityDescription(""), "Activity recorded");
  assert.strictEqual(formatActivityDescription(null), "Activity recorded");
  assert.strictEqual(
    formatActivityDescription('{"status": "lead_imported"}'),
    "status : lead imported"
  );
});
