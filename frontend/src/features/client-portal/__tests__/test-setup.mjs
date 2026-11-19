import { register } from "node:module";

globalThis.__VITE_ENV__ = {
  VITE_API_BASE_URL: "http://localhost:8000",
  VITE_SUPABASE_URL: "https://mock.supabase.co",
  VITE_SUPABASE_PUBLISHABLE_KEY: "mock-anon-key",
};

register(new URL("./test-loader.mjs", import.meta.url));
