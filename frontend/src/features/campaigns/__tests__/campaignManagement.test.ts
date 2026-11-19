import test from "node:test";
import assert from "node:assert/strict";
import { campaignService } from "../services/campaign.service.ts";
import { getNextSyncAt } from "../../sync/services/sync.service.ts";
import type { Campaign, CampaignInput } from "../types/campaign.types.ts";
import { supabase } from "../../../lib/supabase.ts";

// ============================================================================
// 1. URL PARSING & EXTRACTION TESTS
// ============================================================================

test("UNIT: extractSpreadsheetDetails extracts ID and GID correctly", () => {
  const urlWithGid =
    "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit#gid=123456789";
  const result = campaignService.extractSpreadsheetDetails(urlWithGid);
  assert.strictEqual(
    result.spreadsheetId,
    "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms"
  );
  assert.strictEqual(result.worksheetGid, "123456789");

  const urlWithoutGid =
    "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit";
  const resultNoGid = campaignService.extractSpreadsheetDetails(urlWithoutGid);
  assert.strictEqual(
    resultNoGid.spreadsheetId,
    "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms"
  );
  assert.strictEqual(resultNoGid.worksheetGid, null);
});

test("UNIT: extractSpreadsheetDetails rejects invalid URLs", () => {
  // Non-HTTPS
  assert.throws(
    () =>
      campaignService.extractSpreadsheetDetails(
        "http://docs.google.com/spreadsheets/d/abc12345/edit"
      ),
    /valid Google Sheets URL/
  );

  // Wrong domain
  assert.throws(
    () =>
      campaignService.extractSpreadsheetDetails(
        "https://malicious.com/spreadsheets/d/abc12345/edit"
      ),
    /valid Google Sheets URL/
  );

  // Missing spreadsheet ID path
  assert.throws(
    () =>
      campaignService.extractSpreadsheetDetails(
        "https://docs.google.com/spreadsheets"
      ),
    /Unable to extract the Google Spreadsheet ID/
  );
});

// ============================================================================
// 2. CAMPAIGN INPUT VALIDATION TESTS
// ============================================================================

test("UNIT: createCampaign validates campaign name and interval", async () => {
  const invalidNameInput: CampaignInput = {
    client_id: "client-1",
    name: "   ",
    status: "draft",
    sheet_url:
      "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit",
    spreadsheet_id: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms",
    worksheet_gid: null,
    sync_interval_minutes: 30,
  };

  await assert.rejects(
    () => campaignService.createCampaign(invalidNameInput),
    /Campaign name is required/
  );

  const invalidIntervalInput: CampaignInput = {
    client_id: "client-1",
    name: "Valid Campaign",
    status: "draft",
    sheet_url:
      "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit",
    spreadsheet_id: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms",
    worksheet_gid: null,
    sync_interval_minutes: 2, // < 5 min
  };

  await assert.rejects(
    () => campaignService.createCampaign(invalidIntervalInput),
    /Sync interval must be between 5 and 1440 minutes/
  );
});

// ============================================================================
// 3. IMMUTABLE CLIENT ASSIGNMENT ON UPDATE TESTS
// ============================================================================

test("UNIT: updateCampaign omits client_id from update payload", async () => {
  let capturedPayload: Record<string, unknown> | null = null;

  const originalFrom = supabase.from;
  try {
    // Mock Supabase from("campaigns").update(...)
    (supabase as unknown as { from: unknown }).from = (table: string) => {
      assert.strictEqual(table, "campaigns");
      return {
        update: (payload: Record<string, unknown>) => {
          capturedPayload = payload;
          return {
            eq: () => ({
              select: () => ({
                single: async () => ({
                  data: {
                    id: "campaign-123",
                    client_id: "original-client-uuid",
                    name: payload.name,
                    status: payload.status,
                    sheet_url: payload.sheet_url,
                    sync_interval_minutes: payload.sync_interval_minutes,
                  },
                  error: null,
                }),
              }),
            }),
          };
        },
      };
    };

    const input: CampaignInput = {
      client_id: "attempted-new-client-uuid", // Must be ignored!
      name: "Updated Campaign Name",
      status: "active",
      sheet_url:
        "https://docs.google.com/spreadsheets/d/1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms/edit",
      spreadsheet_id: "1BxiMVs0XRA5nFMdKvBdBZjgmUUqptlbs74OgvE2upms",
      worksheet_gid: null,
      sync_interval_minutes: 60,
    };

    await campaignService.updateCampaign("campaign-123", input);

    assert.ok(capturedPayload, "Update payload must be captured");
    assert.strictEqual(
      (capturedPayload as Record<string, unknown>).client_id,
      undefined,
      "client_id must NOT be present in update payload (immutable client assignment)"
    );
    assert.strictEqual(
      (capturedPayload as Record<string, unknown>).name,
      "Updated Campaign Name"
    );
  } finally {
    (supabase as unknown as { from: unknown }).from = originalFrom;
  }
});

// ============================================================================
// 4. CAMPAIGN DELETION FOREIGN KEY ERROR HANDLING TESTS
// ============================================================================

test("UNIT: deleteCampaign catches 23503 foreign key violation and formats friendly error", async () => {
  const originalFrom = supabase.from;
  try {
    (supabase as unknown as { from: unknown }).from = (table: string) => {
      assert.strictEqual(table, "campaigns");
      return {
        delete: () => ({
          eq: async () => ({
            error: {
              code: "23503",
              message:
                'update or delete on table "campaigns" violates foreign key constraint "leads_campaign_id_fkey" on table "leads"',
            },
          }),
        }),
      };
    };

    await assert.rejects(
      () => campaignService.deleteCampaign("campaign-with-leads"),
      /Cannot delete this campaign because it already contains imported leads\. To archive it, change its status to 'Completed' instead\./
    );
  } finally {
    (supabase as unknown as { from: unknown }).from = originalFrom;
  }
});

// ============================================================================
// 5. SCHEDULED SYNC TIME CALCULATION TESTS
// ============================================================================

test("UNIT: getNextSyncAt calculates correct next sync timestamp", () => {
  const sampleCampaign: Campaign = {
    id: "camp-1",
    client_id: "client-1",
    name: "Active Campaign",
    status: "active",
    sheet_url: "https://docs.google.com/spreadsheets/d/abc/edit",
    spreadsheet_id: "abc",
    worksheet_gid: null,
    sync_interval_minutes: 30,
    last_synced_at: "2026-11-16T10:00:00.000Z",
    created_at: "2026-11-16T09:00:00.000Z",
    updated_at: "2026-11-16T10:00:00.000Z",
  };

  const nextSync = getNextSyncAt(sampleCampaign);
  assert.ok(nextSync);
  assert.strictEqual(
    nextSync.toISOString(),
    "2026-11-16T10:30:00.000Z" // +30 minutes
  );

  // Inactive / draft campaign returns null
  const draftCampaign: Campaign = {
    ...sampleCampaign,
    status: "draft",
  };
  assert.strictEqual(getNextSyncAt(draftCampaign), null);
});
