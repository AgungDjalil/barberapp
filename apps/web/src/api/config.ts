/** Runtime API settings, read once from Vite env vars. */
export const USE_MOCKS = import.meta.env.VITE_USE_MOCKS === "true";

/**
 * Base URL of the API. In mock mode MSW intercepts requests to "/api" on the
 * app's own origin. Point VITE_API_BASE_URL at the real backend otherwise,
 * e.g. "https://api.example.com/api".
 */
export const API_BASE_URL = USE_MOCKS
  ? "/api"
  : (import.meta.env.VITE_API_BASE_URL ?? "/api").replace(/\/$/, "");
