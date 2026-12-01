import { z } from "zod";

const optionalNumber = z.preprocess(
  (value) => (value === "" || value === undefined ? undefined : Number(value)),
  z.number().finite().optional(),
);
const optionalString = z
  .string()
  .optional()
  .transform((value) => value?.trim() || undefined);
const optionalUrl = z.preprocess(
  (value) => (value === "" || value === undefined ? undefined : value),
  z.string().url().optional(),
);

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(3001),
  DATABASE_URL: z.string().url(),
  JWT_ACCESS_SECRET: z.string().min(32),
  JWT_REFRESH_SECRET: z.string().min(32),
  OTP_SECRET: z.string().min(32),
  CORS_ORIGIN: z.string().default("http://localhost:3000"),
  GOOGLE_CLIENT_ID: z.string().optional().transform((value) => value || undefined),
  SMTP_HOST: z.string().optional().transform((value) => value || undefined),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: z.string().optional().transform((value) => value || undefined),
  SMTP_PASSWORD: z.string().optional().transform((value) => value || undefined),
  SMTP_SECURE: z
    .enum(["true", "false"])
    .default("false")
    .transform((value) => value === "true"),
  MAIL_FROM: z.string().default("Minh Khoa Vua Trà Sữa <no-reply@minhkhoa.local>"),
  STORE_LATITUDE: optionalNumber,
  STORE_LONGITUDE: optionalNumber,
  DELIVERY_MAX_KM: z.coerce.number().positive().default(6),
  PUBLIC_API_URL: optionalUrl,
  PAYMENT_RETURN_URL: z.string().url().default("http://localhost:3000/payment/result"),
  PAYMENT_CANCEL_URL: z.string().url().default("http://localhost:3000/payment/result"),
  PAYOS_CLIENT_ID: optionalString,
  PAYOS_API_KEY: optionalString,
  PAYOS_CHECKSUM_KEY: optionalString,
  PAYOS_API_URL: z.string().url().default("https://api-merchant.payos.vn"),
  VNPAY_TMN_CODE: optionalString,
  VNPAY_HASH_SECRET: optionalString,
  VNPAY_PAYMENT_URL: z.string().url().default("https://sandbox.vnpayment.vn/paymentv2/vpcpay.html"),
  VNPAY_API_URL: z.string().url().default("https://sandbox.vnpayment.vn/merchant_webapi/api/transaction"),
  MOMO_PARTNER_CODE: optionalString,
  MOMO_ACCESS_KEY: optionalString,
  MOMO_SECRET_KEY: optionalString,
  MOMO_API_URL: z.string().url().default("https://test-payment.momo.vn/v2/gateway/api/create"),
  SHIPPER_PII_ENCRYPTION_KEY: optionalString.refine(
    (value) => value === undefined || value.length >= 32,
    "SHIPPER_PII_ENCRYPTION_KEY must be at least 32 characters.",
  ),
});

export const config = envSchema.parse(process.env);
export const allowedOrigins = config.CORS_ORIGIN.split(",").map((origin) => origin.trim());
