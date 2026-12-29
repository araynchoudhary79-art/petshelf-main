import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { BadRequestException } from "@nestjs/common";
import { RegisterRequestSchema } from "@petshelf/shared-types";
import { ZodValidationPipe } from "./zod-validation.pipe.js";

describe("ZodValidationPipe", () => {
  it("strips unknown fields such as injected role='ADMIN'", () => {
    const pipe = new ZodValidationPipe(RegisterRequestSchema);
    const result = pipe.transform({
      email: "user@petshelf.in",
      password: "securePassword123",
      fullName: "Shahab Khan",
      role: "ADMIN",
    });

    assert.equal(result.email, "user@petshelf.in");
    assert.equal("role" in result, false);
  });

  it("throws BadRequestException with structured VALIDATION_ERROR details", () => {
    const pipe = new ZodValidationPipe(RegisterRequestSchema);
    assert.throws(
      () =>
        pipe.transform({
          email: "not-an-email",
          password: "short",
          fullName: "A",
        }),
      (err: unknown) => {
        assert.ok(err instanceof BadRequestException);
        const body = err.getResponse() as {
          code: string;
          message: string;
          details: Array<{ path: string; message: string; code: string }>;
        };
        assert.equal(body.code, "VALIDATION_ERROR");
        assert.equal(body.message, "Request validation failed");
        assert.ok(Array.isArray(body.details));
        assert.ok(body.details.some((d) => d.path === "email"));
        assert.ok(body.details.some((d) => d.path === "password"));
        return true;
      },
    );
  });
});
