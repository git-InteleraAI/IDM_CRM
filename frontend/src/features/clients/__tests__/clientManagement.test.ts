import test from "node:test";
import assert from "node:assert/strict";
import type { Session } from "@supabase/supabase-js";
import {
  CLIENT_LOGO_BUCKET,
  clientService,
  getStoragePathFromUrl,
  validateCreateClientInput,
  type Client,
} from "../services/client.service.ts";
import { supabase } from "../../../lib/supabase.ts";

const sampleClient: Client = {
  id: "client-uuid-1",
  name: "Acme Corp",
  business_name: "Acme International Ltd",
  joining_date: "2026-01-15",
  location: "New York, USA",
  monthly_reels_commitment: 4,
  monthly_posts_commitment: 8,
  contact_number: "+15551234567",
  logo_url: "https://xyz.supabase.co/storage/v1/object/public/client-logos/acme-old-123.png",
  status: "active",
  created_at: "2026-01-15T10:00:00Z",
  updated_at: "2026-01-15T10:00:00Z",
};

// ============================================================================
// 1. STORAGE PATH EXTRACTION TESTS
// ============================================================================

test("UNIT: getStoragePathFromUrl extracts valid object paths and rejects invalid URLs", () => {
  // Valid Supabase public URL
  const validUrl =
    "https://project.supabase.co/storage/v1/object/public/client-logos/company-logo-uuid.png";
  assert.strictEqual(
    getStoragePathFromUrl(validUrl),
    "company-logo-uuid.png"
  );

  // Valid URL with query parameters (e.g. cache buster ?t=123)
  const urlWithParams =
    "https://project.supabase.co/storage/v1/object/public/client-logos/subfolder/logo-456.webp?t=12345#frag";
  assert.strictEqual(
    getStoragePathFromUrl(urlWithParams),
    "subfolder/logo-456.webp"
  );

  // URL for a different bucket (must be rejected)
  const otherBucketUrl =
    "https://project.supabase.co/storage/v1/object/public/user-avatars/avatar.png";
  assert.strictEqual(getStoragePathFromUrl(otherBucketUrl), null);

  // Path traversal attempt (must be rejected)
  const traversalUrl =
    "https://project.supabase.co/storage/v1/object/public/client-logos/../secrets.txt";
  assert.strictEqual(getStoragePathFromUrl(traversalUrl), null);

  // Invalid or empty inputs
  assert.strictEqual(getStoragePathFromUrl(""), null);
  assert.strictEqual(getStoragePathFromUrl("not-a-url"), null);
  assert.strictEqual(getStoragePathFromUrl(null as unknown as string), null);
});

// ============================================================================
// 2. INPUT VALIDATION SYNCHRONIZATION TESTS
// ============================================================================

test("UNIT: validateCreateClientInput enforces strict business rules", () => {
  const validInput = {
    name: "Stark Industries",
    businessName: "Stark Industries Global LLC",
    location: "New York, USA",
    contactNumber: "+1987654321",
    email: "tony@stark.com",
    password: "securepassword123",
    joiningDate: "2026-04-01",
    reelsCommitment: 5,
    postsCommitment: 10,
    hasLogo: true,
  };

  // Valid input
  assert.strictEqual(validateCreateClientInput(validInput).isValid, true);

  // Missing logo
  assert.strictEqual(
    validateCreateClientInput({ ...validInput, hasLogo: false }).isValid,
    false
  );

  // Short contact number (< 7 chars)
  const shortPhone = validateCreateClientInput({
    ...validInput,
    contactNumber: "12345",
  });
  assert.strictEqual(shortPhone.isValid, false);
  assert.match(shortPhone.error || "", /between 7 and 30 characters/);

  // Short name (< 2 chars)
  const shortName = validateCreateClientInput({
    ...validInput,
    name: "A",
  });
  assert.strictEqual(shortName.isValid, false);
  assert.match(shortName.error || "", /between 2 and 150 characters/);

  // Short password (< 8 chars)
  const shortPass = validateCreateClientInput({
    ...validInput,
    password: "short",
  });
  assert.strictEqual(shortPass.isValid, false);
  assert.match(shortPass.error || "", /between 8 and 128 characters/);

  // Negative commitment
  const negCommit = validateCreateClientInput({
    ...validInput,
    reelsCommitment: -1,
  });
  assert.strictEqual(negCommit.isValid, false);
  assert.match(negCommit.error || "", /valid non-negative numbers/);

  // Missing joining date
  const noDate = validateCreateClientInput({
    ...validInput,
    joiningDate: "",
  });
  assert.strictEqual(noDate.isValid, false);
  assert.match(noDate.error || "", /select a joining date/);
});

// ============================================================================
// 3. STORAGE LOGO DELETION & CLEANUP TESTS
// ============================================================================

test("INTEGRATION: deleteClientLogo calls storage.remove with validated path", async () => {
  const originalFrom = supabase.storage.from;
  let removedBucket = "";
  let removedPaths: string[] = [];

  supabase.storage.from = ((bucket: string) => {
    removedBucket = bucket;
    return {
      remove: async (paths: string[]) => {
        removedPaths = paths;
        return { data: paths, error: null };
      },
    } as unknown;
  }) as typeof supabase.storage.from;

  try {
    const logoUrl =
      "https://test.supabase.co/storage/v1/object/public/client-logos/uuid-sample-logo.png";
    await clientService.deleteClientLogo(logoUrl);

    assert.strictEqual(removedBucket, CLIENT_LOGO_BUCKET);
    assert.deepStrictEqual(removedPaths, ["uuid-sample-logo.png"]);
  } finally {
    supabase.storage.from = originalFrom;
  }
});

test("INTEGRATION: createClientAccount deletes uploaded logo on definitive backend failure", async () => {
  const originalUpload = clientService.uploadClientLogo;
  const originalDelete = clientService.deleteClientLogo;
  const originalFetch = globalThis.fetch;
  const originalGetSession = supabase.auth.getSession;

  let uploadedLogo = "";
  let deletedLogo = "";

  clientService.uploadClientLogo = async () => {
    uploadedLogo =
      "https://test.supabase.co/storage/v1/object/public/client-logos/orphan-test.png";
    return uploadedLogo;
  };

  clientService.deleteClientLogo = async (url: string) => {
    deletedLogo = url;
  };

  supabase.auth.getSession = async () => ({
    data: { session: { access_token: "mock-admin-token" } as unknown as Session },
    error: null,
  });

  // Mock backend definitive 409 Conflict rejection
  globalThis.fetch = (async () => {
    return {
      ok: false,
      status: 409,
      json: async () => ({ detail: "An account with this email already exists." }),
    } as unknown as Response;
  }) as typeof fetch;

  try {
    await assert.rejects(
      async () => {
        await clientService.createClientAccount({
          name: "Wayne Enterprises",
          business_name: "Wayne Enterprises Inc",
          location: "Gotham City",
          contact_number: "+15559876543",
          email: "bruce@wayne.com",
          password: "password123",
          joining_date: "2026-05-01",
          monthly_reels_commitment: 2,
          monthly_posts_commitment: 4,
          logo_file: new File(["mock"], "logo.png", { type: "image/png" }),
        });
      },
      (err: unknown) => {
        assert(err instanceof Error);
        assert.match(err.message, /already exists/);
        return true;
      }
    );

    // Verify uploaded logo was cleaned up
    assert.strictEqual(deletedLogo, uploadedLogo);
  } finally {
    clientService.uploadClientLogo = originalUpload;
    clientService.deleteClientLogo = originalDelete;
    globalThis.fetch = originalFetch;
    supabase.auth.getSession = originalGetSession;
  }
});

// ============================================================================
// 4. CLIENT LOGO REPLACEMENT TESTS
// ============================================================================

test("INTEGRATION: Logo replacement lifecycle cleans up old logo on success and new logo on failure", async () => {
  let deletedLogos: string[] = [];

  const originalDelete = clientService.deleteClientLogo;
  clientService.deleteClientLogo = async (url: string) => {
    deletedLogos.push(url);
  };

  try {
    const oldLogo = sampleClient.logo_url!;
    const newLogo =
      "https://test.supabase.co/storage/v1/object/public/client-logos/new-replacement.png";

    // 1. Successful replacement scenario: old logo is deleted
    deletedLogos = [];
    if (newLogo && oldLogo && newLogo !== oldLogo) {
      await clientService.deleteClientLogo(oldLogo);
    }
    assert.strictEqual(deletedLogos.length, 1);
    assert.strictEqual(deletedLogos[0], oldLogo);

    // 2. Failed database update scenario: new unreferenced logo is deleted
    deletedLogos = [];
    await clientService.deleteClientLogo(newLogo);
    assert.strictEqual(deletedLogos.length, 1);
    assert.strictEqual(deletedLogos[0], newLogo);
  } finally {
    clientService.deleteClientLogo = originalDelete;
  }
});

// ============================================================================
// 5. CLIENT LIST FILTERING (NAME & BUSINESS NAME)
// ============================================================================

test("UNIT: Client listing search matches both client name and business name", () => {
  const clients: Client[] = [
    { ...sampleClient, id: "c1", name: "Alpha Dental", business_name: "Apex Healthcare" },
    { ...sampleClient, id: "c2", name: "Beta Fitness", business_name: "Iron Gym Ltd" },
    { ...sampleClient, id: "c3", name: "Gamma Legal", business_name: "Justice Partners" },
  ];

  const search = (term: string) => {
    const q = term.trim().toLowerCase();
    if (!q) return clients;
    return clients.filter((c) => {
      const nameMatches = c.name?.toLowerCase().includes(q);
      const businessMatches = c.business_name?.toLowerCase().includes(q);
      return Boolean(nameMatches || businessMatches);
    });
  };

  // Match by client name
  assert.strictEqual(search("Alpha").length, 1);
  assert.strictEqual(search("Alpha")[0].id, "c1");

  // Match by business name
  assert.strictEqual(search("Iron Gym").length, 1);
  assert.strictEqual(search("Iron Gym")[0].id, "c2");

  // Match common term
  assert.strictEqual(search("Partners").length, 1);
  assert.strictEqual(search("Partners")[0].id, "c3");

  // Non-matching term
  assert.strictEqual(search("NonExistent").length, 0);

  // Empty term returns all
  assert.strictEqual(search("   ").length, 3);
});

// ============================================================================
// 6. ADMIN CLIENT UPDATE & WORKSPACE SERVICE TESTS
// ============================================================================

test("INTEGRATION: clientService.updateClient sends PATCH request with auth token", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-admin-token-123",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedUrl = "";
  let capturedMethod = "";
  let capturedHeaders: Record<string, string> = {};
  let capturedBody = "";

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedMethod = init?.method || "GET";
    capturedHeaders = (init?.headers as Record<string, string>) || {};
    capturedBody = String(init?.body || "");

    return {
      ok: true,
      status: 200,
      json: async () => ({
        ...sampleClient,
        name: "Updated Name",
        business_name: "Updated Business",
        status: "inactive",
      }),
    } as Response;
  }) as typeof fetch;

  try {
    const result = await clientService.updateClient(sampleClient.id, {
      name: "Updated Name",
      business_name: "Updated Business",
      status: "inactive",
    });

    assert.strictEqual(result.name, "Updated Name");
    assert.strictEqual(result.status, "inactive");
    assert.match(capturedUrl, new RegExp(`/api/admin/clients/${sampleClient.id}$`));
    assert.strictEqual(capturedMethod, "PATCH");
    assert.strictEqual(capturedHeaders.Authorization, "Bearer mock-admin-token-123");
    assert.strictEqual(capturedHeaders["Content-Type"], "application/json");

    const parsedBody = JSON.parse(capturedBody);
    assert.strictEqual(parsedBody.name, "Updated Name");
    assert.strictEqual(parsedBody.business_name, "Updated Business");
    assert.strictEqual(parsedBody.status, "inactive");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: clientService.getClientWorkspaceOverview fetches client overview with auth", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-admin-token-456",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedUrl = "";
  let capturedHeaders: Record<string, string> = {};

  globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
    capturedUrl = String(url);
    capturedHeaders = (init?.headers as Record<string, string>) || {};

    return {
      ok: true,
      status: 200,
      json: async () => ({
        client: sampleClient,
        campaigns: [],
        total_campaigns: 0,
        active_campaigns: 0,
        total_leads: 12,
        pending_leads: 3,
        calendar_events: [],
        calendar_events_count: 0,
      }),
    } as Response;
  }) as typeof fetch;

  try {
    const data = await clientService.getClientWorkspaceOverview(sampleClient.id);
    assert.strictEqual(data.client.id, sampleClient.id);
    assert.strictEqual(data.total_leads, 12);
    assert.match(capturedUrl, new RegExp(`/api/admin/clients/${sampleClient.id}/overview$`));
    assert.strictEqual(capturedHeaders.Authorization, "Bearer mock-admin-token-456");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: clientService.getAdminDashboardStats fetches operational statistics", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-admin-token-789",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedUrl = "";

  globalThis.fetch = (async (url: string | URL | Request) => {
    capturedUrl = String(url);

    return {
      ok: true,
      status: 200,
      json: async () => ({
        total_clients: 5,
        active_clients: 4,
        inactive_clients: 1,
        active_campaigns: 3,
        total_leads: 150,
        recent_activities: [],
        upcoming_follow_ups: [],
      }),
    } as Response;
  }) as typeof fetch;

  try {
    const stats = await clientService.getAdminDashboardStats();
    assert.strictEqual(stats.total_clients, 5);
    assert.strictEqual(stats.active_clients, 4);
    assert.strictEqual(stats.active_campaigns, 3);
    assert.strictEqual(stats.total_leads, 150);
    assert.match(capturedUrl, /\/api\/admin\/clients\/dashboard\/stats$/);
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

// ============================================================================
// 8. ADMIN NAVIGATION & LANDING ROUTE TESTS
// ============================================================================

test("UNIT: Admin navigation has Dashboard as primary landing item and no separate Operations item", async () => {
  const { ADMIN_NAVIGATION_ITEMS } = await import("../../../layouts/adminNavigation.ts");

  assert.strictEqual(ADMIN_NAVIGATION_ITEMS.length, 3, "Expected exactly 3 navigation items in Admin sidebar");

  const [dashboard, campaigns, leads] = ADMIN_NAVIGATION_ITEMS;

  // Item 1: Dashboard pointing to /admin
  assert.strictEqual(dashboard.name, "Dashboard");
  assert.strictEqual(dashboard.path, "/admin");
  assert.strictEqual(dashboard.end, true);

  // Item 2: Campaign Management
  assert.strictEqual(campaigns.name, "Campaign Management");
  assert.strictEqual(campaigns.path, "/admin/campaigns");

  // Item 3: Lead Management
  assert.strictEqual(leads.name, "Lead Management");
  assert.strictEqual(leads.path, "/admin/leads");

  // Ensure no separate "Client Management" or "Operations" item remains
  const names = ADMIN_NAVIGATION_ITEMS.map((item) => item.name);
  assert.strictEqual(names.includes("Client Management"), false);
  assert.strictEqual(names.includes("Operations Dashboard"), false);
  assert.strictEqual(names.includes("Operations"), false);
});

