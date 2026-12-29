import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { EnvConfigService } from "../../config/env-config.service.js";
import { EncryptionService } from "./encryption.service.js";

const VALID_KEY_HEX = "0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef";

function createService(keyHex = VALID_KEY_HEX): EncryptionService {
  return new EncryptionService({ encryptionKeyHex: keyHex } as EnvConfigService);
}

describe("EncryptionService (AES-256-GCM)", () => {
  it("encrypts and decrypts plaintext round-trip with and without AAD", () => {
    const service = createService();
    const pan = "ABCDE1234F";

    const ctNoAad = service.encrypt(pan);
    assert.ok(ctNoAad.startsWith("v1:"));
    assert.equal(service.decrypt(ctNoAad), pan);

    const aad = "seller-123:pan";
    const ctWithAad = service.encrypt(pan, aad);
    assert.equal(service.decrypt(ctWithAad, aad), pan);
  });

  it("generates a fresh random IV on every encryption call", () => {
    const service = createService();
    const ct1 = service.encrypt("1234567890123456", "seller-1:bank_account");
    const ct2 = service.encrypt("1234567890123456", "seller-1:bank_account");

    assert.notEqual(ct1, ct2);
    const iv1 = ct1.split(":")[1];
    const iv2 = ct2.split(":")[1];
    assert.notEqual(iv1, iv2);
  });

  it("fails closed on wrong AAD, tampered ciphertext, tampered tag, or bad version", () => {
    const service = createService();
    const encrypted = service.encrypt("ABCDE1234F", "seller-a:pan");
    const [version, iv, tag, ciphertext] = encrypted.split(":");
    assert.ok(version && iv && tag && ciphertext);

    // Wrong AAD
    assert.throws(() => service.decrypt(encrypted, "seller-b:pan"));
    assert.throws(() => service.decrypt(encrypted));

    // Tampered ciphertext byte
    const ctBuf = Buffer.from(ciphertext, "base64");
    ctBuf[0] = (ctBuf[0] ?? 0) ^ 0xff;
    assert.throws(() =>
      service.decrypt(`${version}:${iv}:${tag}:${ctBuf.toString("base64")}`, "seller-a:pan"),
    );

    // Tampered auth tag byte
    const tagBuf = Buffer.from(tag, "base64");
    tagBuf[0] = (tagBuf[0] ?? 0) ^ 0xff;
    assert.throws(() =>
      service.decrypt(
        `${version}:${iv}:${tagBuf.toString("base64")}:${ciphertext}`,
        "seller-a:pan",
      ),
    );

    // Bad version / malformed payload
    assert.throws(() => service.decrypt(`v2:${iv}:${tag}:${ciphertext}`, "seller-a:pan"));
    assert.throws(() => service.decrypt("not-valid"));
  });

  it("rejects invalid encryption key lengths", () => {
    assert.throws(() => createService("deadbeef"));
    assert.throws(() => createService(""));
  });
});
