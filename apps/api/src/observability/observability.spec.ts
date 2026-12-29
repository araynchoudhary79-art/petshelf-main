import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { initSentry, loadSentryConfig, scrubSensitiveHeaders } from "./sentry.js";

describe("Sentry helpers", () => {
  it("no-ops cleanly when SENTRY_DSN is empty", async () => {
    const initialized = await initSentry({ NODE_ENV: "development", SENTRY_DSN: "" });
    assert.equal(initialized, false);
  });

  it("scrubs authorization and cookie headers", () => {
    const scrubbed = scrubSensitiveHeaders({
      authorization: "Bearer secret",
      cookie: "sid=123",
      "content-type": "application/json",
    });

    assert.equal(scrubbed?.authorization, "[REDACTED]");
    assert.equal(scrubbed?.cookie, "[REDACTED]");
    assert.equal(scrubbed?.["content-type"], "application/json");
  });

  it("defaults sample rate to 0.1 in production", () => {
    const config = loadSentryConfig({
      NODE_ENV: "production",
      SENTRY_DSN: "https://public@example.ingest.sentry.io/1",
    });
    assert.equal(config.environment, "production");
    assert.equal(config.tracesSampleRate, 0.1);
  });
});
