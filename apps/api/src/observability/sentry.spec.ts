import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  captureSentryException,
  initSentry,
  loadSentryConfig,
  scrubSensitiveData,
  scrubSensitiveHeaders,
  type SentryEventLike,
} from "./sentry.js";

describe("Sentry observability", () => {
  it("no-ops cleanly when SENTRY_DSN is unset or empty", async () => {
    let loaderCalled = false;
    const initialized = await initSentry({ NODE_ENV: "test", SENTRY_DSN: "   " }, async () => {
      loaderCalled = true;
      return { init: () => {} };
    });

    assert.equal(initialized, false);
    assert.equal(loaderCalled, false);
    // captureSentryException must remain a safe no-op when disabled
    assert.doesNotThrow(() => captureSentryException(new Error("boom")));
  });

  it("clamps tracesSampleRate and scrubs headers, cookies, signatures, passwords, and tokens", async () => {
    const cfg = loadSentryConfig({
      NODE_ENV: "production",
      SENTRY_DSN: "https://public@sentry.example.com/1",
      SENTRY_TRACES_SAMPLE_RATE: "2.5",
    });
    assert.equal(cfg.tracesSampleRate, 1);

    let capturedOptions: Record<string, unknown> | undefined;
    const capturedCalls: Array<{ err: unknown; context?: unknown }> = [];

    const ok = await initSentry(
      {
        NODE_ENV: "production",
        SENTRY_DSN: "https://public@sentry.example.com/1",
        SENTRY_ENVIRONMENT: "staging",
        SENTRY_TRACES_SAMPLE_RATE: "0.25",
      },
      async () => ({
        init: (options) => {
          capturedOptions = options;
        },
        captureException: (err, context) => {
          capturedCalls.push({ err, context });
        },
      }),
    );

    assert.equal(ok, true);
    assert.equal(capturedOptions?.environment, "staging");
    assert.equal(capturedOptions?.tracesSampleRate, 0.25);
    assert.equal(capturedOptions?.sendDefaultPii, false);

    const beforeSend = capturedOptions?.beforeSend as (event: SentryEventLike) => SentryEventLike;
    const scrubbed = beforeSend({
      request: {
        headers: {
          Authorization: "Bearer super-secret",
          Cookie: "petshelf_refresh_token=abc",
          "Set-Cookie": "sid=xyz",
          "X-Razorpay-Signature": "deadbeef",
          "X-Request-Id": "req-123",
        },
        cookies: { petshelf_refresh_token: "abc" },
        data: {
          email: "buyer@petshelf.in",
          password: "PlainPassword1",
          refreshToken: "tok_123",
          pincode: "302017",
          company: "Jaipur Pets",
          nested: {
            webhook_secret: "whsec_123",
            pan: "ABCDE1234F",
          },
        },
      },
      extra: {
        accessToken: "jwt_abc",
        note: "safe",
      },
    });

    assert.equal(scrubbed.request?.headers?.Authorization, "[REDACTED]");
    assert.equal(scrubbed.request?.headers?.Cookie, "[REDACTED]");
    assert.equal(scrubbed.request?.headers?.["Set-Cookie"], "[REDACTED]");
    assert.equal(scrubbed.request?.headers?.["X-Razorpay-Signature"], "[REDACTED]");
    assert.equal(scrubbed.request?.headers?.["X-Request-Id"], "req-123");
    assert.equal("cookies" in (scrubbed.request ?? {}), false);

    const data = scrubbed.request?.data as Record<string, unknown>;
    assert.equal(data.password, "[REDACTED]");
    assert.equal(data.refreshToken, "[REDACTED]");
    assert.equal(data.pincode, "302017");
    assert.equal(data.company, "Jaipur Pets");
    assert.equal((data.nested as Record<string, unknown>).webhook_secret, "[REDACTED]");
    assert.equal((data.nested as Record<string, unknown>).pan, "[REDACTED]");
    assert.equal(scrubbed.extra?.accessToken, "[REDACTED]");
    assert.equal(scrubbed.extra?.note, "safe");

    captureSentryException(new Error("test 500"), { tags: { status: "500" } });
    assert.equal(capturedCalls.length, 1);

    // Direct helper sanity check & reset global state
    assert.equal(scrubSensitiveHeaders(undefined), undefined);
    assert.deepEqual(scrubSensitiveData(["ok", { api_token: "secret" }]), [
      "ok",
      { api_token: "[REDACTED]" },
    ]);
    await initSentry({ SENTRY_DSN: "" });
  });
});
