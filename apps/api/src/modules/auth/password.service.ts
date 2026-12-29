import { Injectable } from "@nestjs/common";
import argon2 from "argon2";

export const ARGON2ID_OPTIONS = {
  type: argon2.argon2id,
  memoryCost: 19456, // 19 MiB (OWASP minimum recommendation for Argon2id)
  timeCost: 2,
  parallelism: 1,
} as const;

@Injectable()
export class PasswordService {
  private dummyHashPromise: Promise<string> | undefined;

  async hash(plain: string): Promise<string> {
    return argon2.hash(plain, ARGON2ID_OPTIONS);
  }

  async verify(hash: string, plain: string): Promise<boolean> {
    try {
      return await argon2.verify(hash, plain);
    } catch {
      return false;
    }
  }

  async verifyDummy(plain: string): Promise<void> {
    if (!this.dummyHashPromise) {
      this.dummyHashPromise = this.hash("petshelf-dummy-timing-guard-password-000");
    }
    const dummyHash = await this.dummyHashPromise;
    await this.verify(dummyHash, plain);
  }
}
