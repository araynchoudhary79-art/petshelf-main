import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { EnvConfigService } from "../../config/env-config.service.js";

const ALGORITHM = "aes-256-gcm";
const FORMAT_VERSION = "v1";
const KEY_LENGTH_BYTES = 32;
const IV_LENGTH_BYTES = 12;
const AUTH_TAG_LENGTH_BYTES = 16;
const HEX_KEY_REGEX = /^[0-9a-fA-F]{64}$/;

/**
 * AES-256-GCM field-level encryption utility for sensitive PII (e.g., seller PAN, bank account).
 *
 * Serialized format: `v1:<iv_b64>:<tag_b64>:<ciphertext_b64>`
 * - Uses a fresh 12-byte random IV on every encryption call.
 * - Uses a 16-byte GCM authentication tag.
 * - Supports optional Associated Authenticated Data (AAD), e.g., `${sellerId}:pan`,
 *   to prevent ciphertext swapping across records or columns.
 */
@Injectable()
export class EncryptionService {
  private readonly key: Buffer;

  constructor(envConfig: EnvConfigService) {
    const keyHex = envConfig.encryptionKeyHex;
    if (typeof keyHex !== "string" || !HEX_KEY_REGEX.test(keyHex)) {
      throw new Error("ENCRYPTION_KEY_HEX must be a valid 64-character hex string (32 bytes)");
    }
    const key = Buffer.from(keyHex, "hex");
    if (key.length !== KEY_LENGTH_BYTES) {
      throw new Error(`Encryption key must be exactly ${KEY_LENGTH_BYTES} bytes`);
    }
    this.key = key;
  }

  encrypt(plaintext: string, aad?: string): string {
    const iv = randomBytes(IV_LENGTH_BYTES);
    const cipher = createCipheriv(ALGORITHM, this.key, iv, {
      authTagLength: AUTH_TAG_LENGTH_BYTES,
    });

    if (aad !== undefined) {
      cipher.setAAD(Buffer.from(aad, "utf8"));
    }

    const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
    const authTag = cipher.getAuthTag();

    return [
      FORMAT_VERSION,
      iv.toString("base64"),
      authTag.toString("base64"),
      encrypted.toString("base64"),
    ].join(":");
  }

  decrypt(payload: string, aad?: string): string {
    if (typeof payload !== "string" || payload.length === 0) {
      throw new Error("Malformed encrypted payload");
    }

    const parts = payload.split(":");
    if (parts.length !== 4) {
      throw new Error("Malformed encrypted payload format");
    }

    const [version, ivB64, tagB64, ciphertextB64] = parts;
    if (version !== FORMAT_VERSION || !ivB64 || !tagB64 || ciphertextB64 === undefined) {
      throw new Error("Unsupported or malformed encrypted payload version");
    }

    const iv = Buffer.from(ivB64, "base64");
    const authTag = Buffer.from(tagB64, "base64");
    const ciphertext = Buffer.from(ciphertextB64, "base64");

    if (iv.length !== IV_LENGTH_BYTES || authTag.length !== AUTH_TAG_LENGTH_BYTES) {
      throw new Error("Invalid IV or authentication tag length");
    }

    const decipher = createDecipheriv(ALGORITHM, this.key, iv, {
      authTagLength: AUTH_TAG_LENGTH_BYTES,
    });
    decipher.setAuthTag(authTag);

    if (aad !== undefined) {
      decipher.setAAD(Buffer.from(aad, "utf8"));
    }

    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  }
}
