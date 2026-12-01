/**
 * Centralized API base URL resolver and URL builder.
 *
 * Ensures:
 * 1. Trailing slashes are cleanly removed to prevent double slashes when joining paths.
 * 2. In production builds, missing VITE_API_BASE_URL fails fast with a clear error
 *    instead of silently routing requests to localhost.
 * 3. In local development, defaults safely to http://localhost:8000.
 */

export function getApiBaseUrl(): string {
  const envUrl = import.meta.env.VITE_API_BASE_URL;

  if (envUrl && envUrl.trim()) {
    return envUrl.trim().replace(/\/+$/, "");
  }

  if (import.meta.env.PROD) {
    throw new Error(
      "Configuration Error: VITE_API_BASE_URL is not configured in this production deployment. " +
      "Please set VITE_API_BASE_URL in your hosting provider settings (e.g. Vercel dashboard)."
    );
  }

  return "http://localhost:8000";
}

export const API_BASE_URL: string = getApiBaseUrl();

export function buildApiUrl(path: string): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;

  // When production uses same-origin VITE_API_BASE_URL=/api and callers pass "/api/...",
  // avoid duplicating "/api" into "/api/api/...".
  if (
    API_BASE_URL.toLowerCase() === "/api" &&
    (normalizedPath === "/api" || normalizedPath.startsWith("/api/"))
  ) {
    return normalizedPath;
  }

  return `${API_BASE_URL}${normalizedPath}`;
}
