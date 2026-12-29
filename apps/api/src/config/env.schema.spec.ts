import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { validateEnv } from "./env.schema.js";

const validBase = {
  NODE_ENV: "development",
  PORT: "4000",
  DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/petshelf",
  REDIS_URL: "redis://localhost:6379",
  CORS_ALLOWED_ORIGINS: "http://localhost:3000",
  JWT_ACCESS_SECRET: "a_valid_access_secret_with_more_than_32_characters",
  JWT_REFRESH_SECRET: "a_valid_refresh_secret_with_more_than_32_characters",
  ENCRYPTION_KEY_HEX: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
};

const validMumbaiProd = {
  ...validBase,
  NODE_ENV: "production",
  DATABASE_URL: "postgresql://app:strong_db_pass@rds.ap-south-1.example.com:5432/petshelf",
  REDIS_URL: "rediss://redis.ap-south-1.example.com:6379",
  CORS_ALLOWED_ORIGINS: "https://petshelf.in,https://admin.petshelf.in",
  JWT_ACCESS_SECRET: "M9kP2xV7qL4nR8wT1zB6cF3hJ5mN0pQ9sU2vW4yX7zA1",
  JWT_REFRESH_SECRET: "K4mN8pQ2sT6vW0yZ3aC7eG9jL1nP5rU8xB2dF6hJ0kM4",
  ENCRYPTION_KEY_HEX: "9f3c7a1e5b8d2046c4e91f7a3d5b8260e1a4c7935f2b68d04a7e1c935b2f8d64",
  RAZORPAY_KEY_ID: "rzp_live_9K4mN8pQ2sT6vW",
  RAZORPAY_KEY_SECRET: "LiveKeySecret_9f3c7a1e5b8d2046",
  RAZORPAY_WEBHOOK_SECRET: "LiveWebhookSecret_7a3d5b8260e1a4",
  RAZORPAY_MODE: "live",
};

describe("validateEnv", () => {
  it("accepts valid development config", () => {
    const config = validateEnv(validBase);
    assert.equal(config.NODE_ENV, "development");
    assert.equal(config.PORT, 4000);
    assert.deepEqual(config.CORS_ALLOWED_ORIGINS, ["http://localhost:3000"]);
  });

  it("accepts valid Mumbai production config", () => {
    const config = validateEnv(validMumbaiProd);
    assert.equal(config.NODE_ENV, "production");
    assert.equal(config.RAZORPAY_MODE, "live");
    assert.deepEqual(config.CORS_ALLOWED_ORIGINS, [
      "https://petshelf.in",
      "https://admin.petshelf.in",
    ]);
  });

  it("rejects empty, wildcard, HTTP, localhost, and 127.0.0.1 CORS origins in production", () => {
    const badOrigins = [
      "",
      "*",
      "https://*.petshelf.in",
      "http://petshelf.in",
      "https://localhost:3000",
      "https://127.0.0.1:3000",
      "not-a-url",
    ];
    for (const origins of badOrigins) {
      assert.throws(
        () =>
          validateEnv({
            ...validMumbaiProd,
            CORS_ALLOWED_ORIGINS: origins,
          }),
        /CORS_ALLOWED_ORIGINS/,
        `Expected rejection for CORS_ALLOWED_ORIGINS="${origins}"`,
      );
    }

    assert.throws(
      () =>
        validateEnv({
          ...validBase,
          NODE_ENV: "staging",
          CORS_ALLOWED_ORIGINS: "",
        }),
      /CORS_ALLOWED_ORIGINS/,
    );
  });

  it("rejects missing, test, dummy, or short Razorpay credentials in production", () => {
    assert.throws(
      () =>
        validateEnv({
          ...validMumbaiProd,
          RAZORPAY_KEY_ID: undefined,
        }),
      /RAZORPAY_KEY_ID/,
    );
    assert.throws(
      () =>
        validateEnv({
          ...validMumbaiProd,
          RAZORPAY_KEY_ID: "rzp_test_1234567890abcdef",
        }),
      /rzp_live_/,
    );
    assert.throws(
      () =>
        validateEnv({
          ...validMumbaiProd,
          RAZORPAY_KEY_SECRET: "changeme_changeme_changeme",
        }),
      /RAZORPAY_KEY_SECRET/,
    );
    assert.throws(
      () =>
        validateEnv({
          ...validMumbaiProd,
          RAZORPAY_WEBHOOK_SECRET: "dummy",
        }),
      /RAZORPAY_WEBHOOK_SECRET/,
    );
  });

  it("rejects weak, identical, or trivial repeating auth and encryption secrets in production", () => {
    assert.throws(
      () =>
        validateEnv({
          ...validMumbaiProd,
          JWT_ACCESS_SECRET: "a".repeat(40),
        }),
      /JWT_ACCESS_SECRET/,
    );
    assert.throws(
      () =>
        validateEnv({
          ...validMumbaiProd,
          JWT_REFRESH_SECRET: validMumbaiProd.JWT_ACCESS_SECRET,
        }),
      /distinct/,
    );
    assert.throws(
      () =>
        validateEnv({
          ...validMumbaiProd,
          ENCRYPTION_KEY_HEX: "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef",
        }),
      /ENCRYPTION_KEY_HEX/,
    );
    assert.throws(
      () =>
        validateEnv({
          ...validMumbaiProd,
          ENCRYPTION_KEY_HEX: "a".repeat(64),
        }),
      /ENCRYPTION_KEY_HEX/,
    );
  });

  it("rejects short JWT secrets and invalid ENCRYPTION_KEY_HEX in any environment", () => {
    assert.throws(
      () =>
        validateEnv({
          ...validBase,
          JWT_ACCESS_SECRET: "too_short",
        }),
      /JWT_ACCESS_SECRET/,
    );
    assert.throws(
      () =>
        validateEnv({
          ...validBase,
          ENCRYPTION_KEY_HEX: "not-a-valid-hex-key",
        }),
      /ENCRYPTION_KEY_HEX/,
    );
  });

  it("validates R2 credentials strictly when R2 is configured in production", () => {
    const validR2Prod = {
      ...validMumbaiProd,
      R2_ENDPOINT: "https://acct123.r2.cloudflarestorage.com",
      R2_ACCESS_KEY_ID: "liveR2AccessKey9876",
      R2_SECRET_ACCESS_KEY: "liveR2SecretKey_9f3c7a1e5b8d2046",
      R2_BUCKET_PUBLIC: "petshelf-public-prod",
      R2_BUCKET_PRIVATE: "petshelf-private-prod",
    };
    const parsed = validateEnv(validR2Prod);
    assert.equal(parsed.R2_BUCKET_PRIVATE, "petshelf-private-prod");

    assert.throws(
      () =>
        validateEnv({
          ...validR2Prod,
          R2_ENDPOINT: "http://localhost:9000",
        }),
      /R2_ENDPOINT/,
    );
    assert.throws(
      () =>
        validateEnv({
          ...validR2Prod,
          R2_BUCKET_PRIVATE: validR2Prod.R2_BUCKET_PUBLIC,
        }),
      /R2_BUCKET_PRIVATE/,
    );
  });
});
