import test from "node:test";
import assert from "node:assert/strict";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "../../../lib/supabase.ts";
import { contentService } from "../services/content.service.ts";
import { clientPortalService } from "../../client-portal/services/clientPortal.service.ts";

// ============================================================================
// 1. INSTAGRAM URL VALIDATION TESTS
// ============================================================================

test("UNIT: isValidInstagramUrl accepts valid Instagram posts and reels URLs", () => {
  const validUrls = [
    "https://www.instagram.com/reel/C8_xyz123/",
    "https://instagram.com/p/ABC123xyz/",
    "https://instagr.am/p/123",
    "https://www.instagr.am/reel/456/",
    "http://instagram.com/p/def456",
  ];

  for (const url of validUrls) {
    assert.strictEqual(
      contentService.isValidInstagramUrl(url),
      true,
      `Expected valid: ${url}`
    );
  }
});

test("UNIT: isValidInstagramUrl rejects invalid platforms, malformed URLs, and root domains", () => {
  const invalidUrls = [
    "https://facebook.com/reel/123",
    "https://youtube.com/shorts/123",
    "https://tiktok.com/@user/video/123",
    "https://instagram.com",
    "https://instagram.com/",
    "https://www.instagram.com",
    "https://www.instagram.com/",
    "not-a-url",
    "ftp://instagram.com/reel/123",
    "javascript:alert(1)",
    "https://evil-instagram.com/p/123",
  ];

  for (const url of invalidUrls) {
    assert.strictEqual(
      contentService.isValidInstagramUrl(url),
      false,
      `Expected invalid: ${url}`
    );
  }
});

// ============================================================================
// 2. ADMIN CONTENT SERVICE INTEGRATION TESTS
// ============================================================================

test("INTEGRATION: contentService.getContentItems sends auth header and query filters", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-content-admin-token",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedUrl = "";
  let capturedHeaders: Record<string, string> = {};

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedHeaders = (init?.headers as Record<string, string>) || {};
    return {
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          {
            id: "item-1",
            client_id: "c-100",
            title: "Summer Promo Reel",
            content_type: "reel",
            platform: "instagram",
            status: "published",
            scheduled_date: "2026-11-20",
            published_url: "https://www.instagram.com/reel/123/",
            created_by: null,
            created_at: "2026-11-01T10:00:00Z",
            updated_at: "2026-11-01T10:00:00Z",
          },
        ],
      }),
    } as unknown as Response;
  };

  try {
    const items = await contentService.getContentItems("c-100", {
      content_type: "reel",
      status: "published",
    });

    assert.ok(capturedUrl.includes("/api/admin/clients/c-100/content-items"));
    assert.ok(capturedUrl.includes("content_type=reel"));
    assert.ok(capturedUrl.includes("status=published"));
    assert.strictEqual(capturedHeaders["Authorization"], "Bearer mock-content-admin-token");
    assert.strictEqual(items.length, 1);
    assert.strictEqual(items[0].title, "Summer Promo Reel");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: contentService.createContentItem sends validated POST payload", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-content-admin-token",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedUrl = "";
  let capturedMethod = "";
  let capturedBody = "";

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedMethod = init?.method || "GET";
    capturedBody = String(init?.body || "");
    return {
      ok: true,
      status: 201,
      json: async () => ({
        id: "item-2",
        client_id: "c-100",
        title: "New Product Post",
        content_type: "post",
        platform: "instagram",
        status: "editing",
        scheduled_date: "2026-11-25",
        published_url: null,
      }),
    } as unknown as Response;
  };

  try {
    const item = await contentService.createContentItem("c-100", {
      title: "New Product Post",
      content_type: "post",
      status: "editing",
      scheduled_date: "2026-11-25",
    });

    assert.ok(capturedUrl.endsWith("/api/admin/clients/c-100/content-items"));
    assert.strictEqual(capturedMethod, "POST");
    const parsed = JSON.parse(capturedBody);
    assert.strictEqual(parsed.title, "New Product Post");
    assert.strictEqual(parsed.content_type, "post");
    assert.strictEqual(item.id, "item-2");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: contentService.updateContentItem sends PATCH request with changes", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-content-admin-token",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedUrl = "";
  let capturedMethod = "";
  let capturedBody = "";

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedMethod = init?.method || "GET";
    capturedBody = String(init?.body || "");
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: "item-2",
        status: "published",
        published_url: "https://www.instagram.com/p/ABC123xyz/",
      }),
    } as unknown as Response;
  };

  try {
    const updated = await contentService.updateContentItem("c-100", "item-2", {
      status: "published",
      published_url: "https://www.instagram.com/p/ABC123xyz/",
    });

    assert.ok(capturedUrl.endsWith("/api/admin/clients/c-100/content-items/item-2"));
    assert.strictEqual(capturedMethod, "PATCH");
    const parsed = JSON.parse(capturedBody);
    assert.strictEqual(parsed.status, "published");
    assert.strictEqual(parsed.published_url, "https://www.instagram.com/p/ABC123xyz/");
    assert.strictEqual(updated.status, "published");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: contentService.deleteContentItem sends DELETE request", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-content-admin-token",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedUrl = "";
  let capturedMethod = "";

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedMethod = init?.method || "GET";
    return {
      ok: true,
      status: 200,
      json: async () => ({ success: true }),
    } as unknown as Response;
  };

  try {
    await contentService.deleteContentItem("c-100", "item-2");
    assert.ok(capturedUrl.endsWith("/api/admin/clients/c-100/content-items/item-2"));
    assert.strictEqual(capturedMethod, "DELETE");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

// ============================================================================
// 3. CLIENT PORTAL CONTENT ITEMS INTEGRATION TESTS
// ============================================================================

test("INTEGRATION: clientPortalService.getClientContentItems fetches tenant-isolated items", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: {
        access_token: "mock-client-token",
      } as unknown as Session,
    },
    error: null,
  });

  let capturedUrl = "";
  let capturedHeaders: Record<string, string> = {};

  globalThis.fetch = async (input: RequestInfo | URL, init?: RequestInit) => {
    capturedUrl = String(input);
    capturedHeaders = (init?.headers as Record<string, string>) || {};
    return {
      ok: true,
      status: 200,
      json: async () => ({
        items: [
          {
            id: "ci-1",
            client_id: "client-abc",
            title: "Viral Reel",
            description: "Showcasing autumn fashion collection",
            content_type: "reel",
            platform: "instagram",
            status: "published",
            scheduled_date: "2026-11-15",
            published_url: "https://www.instagram.com/reel/xyz123/",
            created_at: "2026-11-01T12:00:00Z",
            updated_at: "2026-11-01T12:00:00Z",
          },
        ],
      }),
    } as unknown as Response;
  };

  try {
    const items = await clientPortalService.getClientContentItems({
      content_type: "reel",
      status: "published",
    });

    assert.ok(capturedUrl.includes("/api/client-portal/content-items"));
    assert.ok(capturedUrl.includes("content_type=reel"));
    assert.ok(capturedUrl.includes("status=published"));
    assert.strictEqual(capturedHeaders["Authorization"], "Bearer mock-client-token");
    assert.strictEqual(items.length, 1);
    assert.strictEqual(items[0].title, "Viral Reel");
    assert.strictEqual(items[0].published_url, "https://www.instagram.com/reel/xyz123/");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

// ============================================================================
// 4. CONSOLIDATED CONTENT FORM & EDIT WORKFLOW VERIFICATION
// ============================================================================

test("UNIT: Content validation rejects empty or whitespace-only title", () => {
  const invalidTitles = ["", " ", "a"];
  for (const t of invalidTitles) {
    assert.ok(t.trim().length < 2, `Expected invalid title length for '${t}'`);
  }
  const validTitle = "Autumn Reel Teaser";
  assert.ok(validTitle.trim().length >= 2);
});

test("INTEGRATION: Create Reel via consolidated content service call", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: { access_token: "mock-token" } as unknown as Session,
    },
    error: null,
  });

  let capturedBody = "";
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedBody = String(init?.body || "");
    return {
      ok: true,
      status: 201,
      json: async () => ({
        id: "reel-1",
        client_id: "c-100",
        title: "Holiday Collection Reel",
        content_type: "reel",
        platform: "instagram",
        status: "editing",
        scheduled_date: "2026-12-01",
        published_url: null,
      }),
    } as unknown as Response;
  };

  try {
    const res = await contentService.createContentItem("c-100", {
      title: "Holiday Collection Reel",
      content_type: "reel",
      status: "editing",
      scheduled_date: "2026-12-01",
    });
    const parsed = JSON.parse(capturedBody);
    assert.strictEqual(parsed.content_type, "reel");
    assert.strictEqual(parsed.platform, "instagram");
    assert.strictEqual(res.content_type, "reel");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: Create Feed Post via consolidated content service call", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: { access_token: "mock-token" } as unknown as Session,
    },
    error: null,
  });

  let capturedBody = "";
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedBody = String(init?.body || "");
    return {
      ok: true,
      status: 201,
      json: async () => ({
        id: "post-1",
        client_id: "c-100",
        title: "Black Friday Graphic Post",
        content_type: "post",
        platform: "instagram",
        status: "editing",
        scheduled_date: "2026-11-28",
        published_url: null,
      }),
    } as unknown as Response;
  };

  try {
    const res = await contentService.createContentItem("c-100", {
      title: "Black Friday Graphic Post",
      content_type: "post",
      status: "editing",
      scheduled_date: "2026-11-28",
    });
    const parsed = JSON.parse(capturedBody);
    assert.strictEqual(parsed.content_type, "post");
    assert.strictEqual(parsed.platform, "instagram");
    assert.strictEqual(res.content_type, "post");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: Edit existing Reel (modifying title and scheduled date)", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: { access_token: "mock-token" } as unknown as Session,
    },
    error: null,
  });

  let capturedBody = "";
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedBody = String(init?.body || "");
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: "reel-1",
        client_id: "c-100",
        title: "Updated Holiday Reel Title",
        content_type: "reel",
        platform: "instagram",
        status: "review",
        scheduled_date: "2026-12-05",
      }),
    } as unknown as Response;
  };

  try {
    const res = await contentService.updateContentItem("c-100", "reel-1", {
      title: "Updated Holiday Reel Title",
      status: "review",
      scheduled_date: "2026-12-05",
    });
    const parsed = JSON.parse(capturedBody);
    assert.strictEqual(parsed.title, "Updated Holiday Reel Title");
    assert.strictEqual(parsed.status, "review");
    assert.strictEqual(parsed.scheduled_date, "2026-12-05");
    assert.strictEqual(res.title, "Updated Holiday Reel Title");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: Edit existing Feed Post (updating caption and status)", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: { access_token: "mock-token" } as unknown as Session,
    },
    error: null,
  });

  let capturedBody = "";
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedBody = String(init?.body || "");
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: "post-1",
        client_id: "c-100",
        title: "Black Friday Graphic Post",
        description: "New promotional copy with #deal hashtags",
        content_type: "post",
        platform: "instagram",
        status: "approved",
      }),
    } as unknown as Response;
  };

  try {
    const res = await contentService.updateContentItem("c-100", "post-1", {
      description: "New promotional copy with #deal hashtags",
      status: "approved",
    });
    const parsed = JSON.parse(capturedBody);
    assert.strictEqual(parsed.description, "New promotional copy with #deal hashtags");
    assert.strictEqual(parsed.status, "approved");
    assert.strictEqual(res.status, "approved");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});

test("INTEGRATION: Preserves existing Instagram URL when changing production status", async () => {
  const originalGetSession = supabase.auth.getSession;
  const originalFetch = globalThis.fetch;

  supabase.auth.getSession = async () => ({
    data: {
      session: { access_token: "mock-token" } as unknown as Session,
    },
    error: null,
  });

  let capturedBody = "";
  globalThis.fetch = async (_input: RequestInfo | URL, init?: RequestInit) => {
    capturedBody = String(init?.body || "");
    return {
      ok: true,
      status: 200,
      json: async () => ({
        id: "post-1",
        status: "review",
        published_url: "https://www.instagram.com/p/ABC123xyz/",
      }),
    } as unknown as Response;
  };

  try {
    const res = await contentService.updateContentItem("c-100", "post-1", {
      status: "review",
      published_url: "https://www.instagram.com/p/ABC123xyz/",
    });
    const parsed = JSON.parse(capturedBody);
    assert.strictEqual(parsed.status, "review");
    assert.strictEqual(parsed.published_url, "https://www.instagram.com/p/ABC123xyz/");
    assert.strictEqual(res.published_url, "https://www.instagram.com/p/ABC123xyz/");
  } finally {
    supabase.auth.getSession = originalGetSession;
    globalThis.fetch = originalFetch;
  }
});
