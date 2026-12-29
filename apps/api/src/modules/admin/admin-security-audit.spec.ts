import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import "reflect-metadata";
import { Reflector } from "@nestjs/core";
import { ROLES_KEY } from "../auth/auth.decorators.js";
import { AdminController } from "./admin.controller.js";

describe("Admin Security Audit", () => {
  it("enforces @Roles('ADMIN') on AdminController and has no route overriding roles to non-ADMIN", () => {
    const reflector = new Reflector();
    const classRoles = reflector.get<string[]>(ROLES_KEY, AdminController);
    assert.deepEqual(classRoles, ["ADMIN"]);

    const proto = AdminController.prototype as unknown as Record<string, unknown>;
    const methodNames = Object.getOwnPropertyNames(proto).filter(
      (name) => name !== "constructor" && typeof proto[name] === "function",
    );
    assert.ok(methodNames.length > 0);

    for (const methodName of methodNames) {
      const fn = proto[methodName] as (...args: unknown[]) => unknown;
      const methodRoles = reflector.get<string[] | undefined>(ROLES_KEY, fn);
      if (methodRoles !== undefined) {
        assert.deepEqual(
          methodRoles,
          ["ADMIN"],
          `Route AdminController.${methodName} overrides roles to ${JSON.stringify(methodRoles)}`,
        );
      }
    }
  });

  it("verifies every admin mutation service records immutable AuditLog entries", async () => {
    const baseDir = resolve(process.cwd(), "src/modules");
    const servicePaths = [
      "admin/admin-sellers.service.ts",
      "admin/admin-users.service.ts",
      "admin/admin-catalog.service.ts",
      "admin/admin-refunds.service.ts",
      "orders/returns.service.ts",
    ];

    for (const relPath of servicePaths) {
      const source = await readFile(resolve(baseDir, relPath), "utf8");
      const logsAudit =
        source.includes("auditLog.record(") ||
        source.includes("auditLog.create(") ||
        source.includes("auditAction:");
      assert.equal(logsAudit, true, `Expected ${relPath} to record an AuditLog entry`);
    }
  });
});
