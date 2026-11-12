import { setupWorker } from "msw/browser";
import { handlers } from "./handlers";
import { getDb } from "./store";

export const worker = setupWorker(...handlers);

export async function startMockApi(): Promise<void> {
  getDb(); // seed or load before the first request
  await worker.start({
    quiet: true,
    serviceWorker: { url: `${import.meta.env.BASE_URL}mockServiceWorker.js` },
    onUnhandledFrame: "bypass",
  });
}
