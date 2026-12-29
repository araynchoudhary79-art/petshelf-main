import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { PasswordService } from "./password.service.js";

describe("PasswordService", () => {
  const service = new PasswordService();

  it("produces an Argon2id hash with OWASP-compliant parameters", async () => {
    const hash = await service.hash("StrongPass1");
    assert.ok(hash.startsWith("$argon2id$"), `Expected $argon2id$ prefix, got ${hash}`);
    assert.ok(hash.includes("m=19456"), `Expected m=19456 in hash: ${hash}`);
    assert.ok(hash.includes("t=2"), `Expected t=2 in hash: ${hash}`);
    assert.ok(hash.includes("p=1"), `Expected p=1 in hash: ${hash}`);
  });

  it("verifies a matching password and rejects a wrong password", async () => {
    const hash = await service.hash("StrongPass1");
    assert.equal(await service.verify(hash, "StrongPass1"), true);
    assert.equal(await service.verify(hash, "WrongPass1"), false);
  });

  it("returns false for malformed hashes instead of throwing", async () => {
    assert.equal(await service.verify("not-a-valid-hash", "StrongPass1"), false);
  });
});
