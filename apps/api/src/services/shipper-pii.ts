import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { config } from "../config";
import { AppError } from "../errors";

function encryptionKey(): Buffer {
  if (!config.SHIPPER_PII_ENCRYPTION_KEY) {
    throw new AppError(
      503,
      "SHIPPER_PII_ENCRYPTION_NOT_CONFIGURED",
      "Chưa cấu hình mã hóa dữ liệu hồ sơ shipper trong .env.",
    );
  }
  return createHash("sha256").update(config.SHIPPER_PII_ENCRYPTION_KEY, "utf8").digest();
}

export function encryptShipperPii(value: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", encryptionKey(), iv);
  const encrypted = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return `${iv.toString("hex")}.${cipher.getAuthTag().toString("hex")}.${encrypted.toString("hex")}`;
}

export function decryptShipperPii(value: string): string {
  const [ivHex, tagHex, ciphertextHex] = value.split(".");
  if (!ivHex || !tagHex || !ciphertextHex) {
    throw new AppError(500, "INVALID_ENCRYPTED_SHIPPER_DATA", "Dữ liệu hồ sơ shipper được mã hóa không hợp lệ.");
  }
  const decipher = createDecipheriv("aes-256-gcm", encryptionKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}
