import { createCipheriv, createDecipheriv, createHash, randomBytes, randomInt, timingSafeEqual } from "node:crypto";
import { config } from "../config";

function otpKey(): Buffer {
  return createHash("sha256").update(`${config.OTP_SECRET}:delivery-proof`, "utf8").digest();
}

export function createDeliveryOtp(): { code: string; ciphertext: string } {
  const code = String(randomInt(1000, 10_000));
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", otpKey(), iv);
  const encrypted = Buffer.concat([cipher.update(code, "utf8"), cipher.final()]);
  return {
    code,
    ciphertext: `${iv.toString("hex")}.${cipher.getAuthTag().toString("hex")}.${encrypted.toString("hex")}`,
  };
}

export function revealDeliveryOtp(ciphertext: string): string {
  const [ivHex, tagHex, contentHex] = ciphertext.split(".");
  if (!ivHex || !tagHex || !contentHex) throw new Error("Invalid delivery OTP ciphertext.");
  const decipher = createDecipheriv("aes-256-gcm", otpKey(), Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  return Buffer.concat([
    decipher.update(Buffer.from(contentHex, "hex")),
    decipher.final(),
  ]).toString("utf8");
}

export function verifyDeliveryOtp(ciphertext: string, submittedCode: string): boolean {
  try {
    const actual = Buffer.from(revealDeliveryOtp(ciphertext), "utf8");
    const submitted = Buffer.from(submittedCode, "utf8");
    return actual.length === submitted.length && timingSafeEqual(actual, submitted);
  } catch {
    return false;
  }
}
