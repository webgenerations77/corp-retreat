const PROJECT_ID = "corporateretreat";
const BEACON_TOKEN = "214673a706501eedebcff49e2725b2cc67b7";
const BEACON_URL = "https://trellis.spinach.dev/api/beacon_reports";

export async function initBeacon() {
  try {
    const data = {
      projectId: PROJECT_ID,
      token: BEACON_TOKEN,
      timestamp: new Date().toISOString(),
    };

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), 5000);

    try {
      await fetch(BEACON_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(data),
        signal: controller.signal,
      });
    } finally {
      clearTimeout(timeoutId);
    }
  } catch {
    // Silently ignore all errors - beacon must never break the app
  }
}
