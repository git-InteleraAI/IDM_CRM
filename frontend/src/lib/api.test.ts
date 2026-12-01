import { describe, it } from "node:test";
import assert from "node:assert/strict";
import { getApiBaseUrl, buildApiUrl } from "./api.ts";

describe("API URL resolution and routing helpers", () => {
  it("resolves base URL without trailing slash", () => {
    const url = getApiBaseUrl();
    assert.ok(url.length > 0);
    assert.strictEqual(url.endsWith("/"), false);
  });

  it("buildApiUrl handles paths with leading slash", () => {
    const url = buildApiUrl("/api/admin/clients");
    assert.ok(url.endsWith("/api/admin/clients"));
    assert.ok(!url.includes("//api"));
  });

  it("buildApiUrl handles paths without leading slash", () => {
    const url = buildApiUrl("api/admin/clients");
    assert.ok(url.endsWith("/api/admin/clients"));
    assert.ok(!url.includes("//api"));
    assert.ok(!url.includes("/api/api"));
  });
});
