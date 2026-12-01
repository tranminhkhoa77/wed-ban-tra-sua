import { OrderStatus, PaymentProvider, PaymentStatus, Prisma } from "@prisma/client";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { config } from "../config";
import { AppError } from "../errors";
import { asyncHandler } from "../middleware/async-handler";
import { authenticate } from "../middleware/auth";
import { requireCsrf } from "../middleware/csrf";
import { prisma } from "../prisma";
import {
  signPayosData,
  signVnpayData,
  signMomoRequest,
  verifyMomoSignature,
  verifyPayosSignature,
  verifyVnpaySignature,
} from "../services/payment-signatures";

const router = Router();
const intentSchema = z.object({
  provider: z.nativeEnum(PaymentProvider),
});
const payosWebhookSchema = z.object({
  code: z.string().optional(),
  success: z.boolean().optional(),
  data: z.record(z.string(), z.unknown()),
  signature: z.string().min(1),
});
const momoWebhookSchema = z.object({
  accessKey: z.string(),
  amount: z.union([z.string(), z.number()]).transform(String),
  extraData: z.string(),
  message: z.string(),
  orderId: z.string(),
  orderInfo: z.string(),
  orderType: z.string(),
  partnerCode: z.string(),
  payType: z.string(),
  requestId: z.string(),
  responseTime: z.union([z.string(), z.number()]).transform(String),
  resultCode: z.union([z.string(), z.number()]).transform(String),
  transId: z.union([z.string(), z.number()]).transform(String),
  signature: z.string().min(1),
});

type PaymentEvent = {
  eventId: string;
  eventType: string;
  amountVnd: number;
  successful: boolean;
  payload: Prisma.InputJsonObject;
};

function providerUnavailable(provider: PaymentProvider): never {
  const message: Record<PaymentProvider, string> = {
    PAYOS: "PayOS chưa được cấu hình đầy đủ trong file .env.",
    VNPAY: "VNPAY chưa được cấu hình đầy đủ trong file .env.",
    MOMO: "MoMo chưa được cấu hình đầy đủ trong file .env.",
  };
  throw new AppError(503, "PAYMENT_PROVIDER_UNAVAILABLE", message[provider]);
}

function getPublicApiUrl(): string {
  if (!config.PUBLIC_API_URL) {
    throw new AppError(
      503,
      "PAYMENT_WEBHOOK_URL_REQUIRED",
      "Cần cấu hình PUBLIC_API_URL (HTTPS) để cổng thanh toán gửi webhook.",
    );
  }
  const publicUrl = new URL(config.PUBLIC_API_URL);
  if (publicUrl.protocol !== "https:") {
    throw new AppError(503, "HTTPS_WEBHOOK_URL_REQUIRED", "PUBLIC_API_URL phải dùng HTTPS.");
  }
  return publicUrl.toString().replace(/\/+$/, "");
}

function paymentReturnUrl(providerRef: string, cancelled = false): string {
  const url = new URL(cancelled ? config.PAYMENT_CANCEL_URL : config.PAYMENT_RETURN_URL);
  url.searchParams.set("paymentRef", providerRef);
  return url.toString();
}

function expiryTime(orderCreatedAt: Date): Date {
  return new Date(Math.min(Date.now() + 15 * 60 * 1000, orderCreatedAt.getTime() + 15 * 60 * 1000));
}

function formatVietnamDate(date: Date): string {
  const local = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return `${local.getUTCFullYear()}${String(local.getUTCMonth() + 1).padStart(2, "0")}${String(
    local.getUTCDate(),
  ).padStart(2, "0")}${String(local.getUTCHours()).padStart(2, "0")}${String(
    local.getUTCMinutes(),
  ).padStart(2, "0")}${String(local.getUTCSeconds()).padStart(2, "0")}`;
}

function makeProviderOrderRef(): string {
  return `${Date.now().toString(36)}${randomBytes(4).toString("hex")}`.toUpperCase();
}

function makePayosOrderCode(): string {
  return String(Date.now() * 1000 + randomInt(1000));
}

function jsonPayload(values: Record<string, string | number | boolean | undefined>): Prisma.InputJsonObject {
  const payload: Record<string, Prisma.InputJsonValue> = {};
  for (const [key, value] of Object.entries(values)) {
    if (value !== undefined) payload[key] = value;
  }
  return payload;
}

function digestEvent(payload: Prisma.InputJsonObject): string {
  return createHash("sha256").update(JSON.stringify(payload)).digest("hex");
}

async function payosIntent(
  amountVnd: number,
  orderCode: string,
  customerName: string,
  customerEmail: string,
  expiresAt: Date,
): Promise<{ checkoutUrl: string; qrCode?: string }> {
  const { PAYOS_CLIENT_ID, PAYOS_API_KEY, PAYOS_CHECKSUM_KEY } = config;
  if (!PAYOS_CLIENT_ID || !PAYOS_API_KEY || !PAYOS_CHECKSUM_KEY) providerUnavailable(PaymentProvider.PAYOS);
  const numericOrderCode = Number(orderCode);
  const cancelUrl = paymentReturnUrl(orderCode, true);
  const returnUrl = paymentReturnUrl(orderCode);
  const description = `MK${orderCode.slice(-7)}`;
  const signature = signPayosData(
    { amount: amountVnd, cancelUrl, description, orderCode: numericOrderCode, returnUrl },
    PAYOS_CHECKSUM_KEY,
  );
  let response: Response;
  try {
    response = await fetch(`${config.PAYOS_API_URL}/v2/payment-requests`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-client-id": PAYOS_CLIENT_ID,
        "x-api-key": PAYOS_API_KEY,
      },
      body: JSON.stringify({
        orderCode: numericOrderCode,
        amount: amountVnd,
        description,
        buyerName: customerName,
        buyerEmail: customerEmail,
        cancelUrl,
        returnUrl,
        expiredAt: Math.floor(expiresAt.getTime() / 1000),
        signature,
      }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new AppError(502, "PAYOS_UNREACHABLE", "Không kết nối được PayOS. Vui lòng thử lại.");
  }
  const result = await response.json().catch(() => null) as
    | { code?: string; data?: { checkoutUrl?: string; qrCode?: string } }
    | null;
  if (!response.ok || result?.code !== "00" || !result.data?.checkoutUrl) {
    throw new AppError(502, "PAYOS_CREATE_FAILED", "PayOS không thể tạo liên kết thanh toán.");
  }
  return { checkoutUrl: result.data.checkoutUrl, qrCode: result.data.qrCode };
}

function vnpayIntent(
  amountVnd: number,
  providerRef: string,
  requestIp: string,
  expiresAt: Date,
): { checkoutUrl: string } {
  const { VNPAY_TMN_CODE, VNPAY_HASH_SECRET } = config;
  if (!VNPAY_TMN_CODE || !VNPAY_HASH_SECRET) providerUnavailable(PaymentProvider.VNPAY);
  const params: Record<string, string> = {
    vnp_Version: "2.1.0",
    vnp_Command: "pay",
    vnp_TmnCode: VNPAY_TMN_CODE,
    vnp_Amount: String(amountVnd * 100),
    vnp_CreateDate: formatVietnamDate(new Date()),
    vnp_CurrCode: "VND",
    vnp_IpAddr: requestIp,
    vnp_Locale: "vn",
    vnp_OrderInfo: `Thanh toan don Minh Khoa ${providerRef}`,
    vnp_OrderType: "other",
    vnp_ReturnUrl: paymentReturnUrl(providerRef),
    vnp_TxnRef: providerRef,
    vnp_ExpireDate: formatVietnamDate(expiresAt),
  };
  const signature = signVnpayData(params, VNPAY_HASH_SECRET);
  const query = new URLSearchParams(
    Object.entries(params).sort(([left], [right]) => left.localeCompare(right)),
  );
  query.set("vnp_SecureHash", signature);
  return { checkoutUrl: `${config.VNPAY_PAYMENT_URL}?${query.toString()}` };
}

async function momoIntent(
  amountVnd: number,
  providerRef: string,
  orderCode: string,
): Promise<{ checkoutUrl: string }> {
  const { MOMO_PARTNER_CODE, MOMO_ACCESS_KEY, MOMO_SECRET_KEY } = config;
  if (!MOMO_PARTNER_CODE || !MOMO_ACCESS_KEY || !MOMO_SECRET_KEY) providerUnavailable(PaymentProvider.MOMO);
  const ipnUrl = `${getPublicApiUrl()}/api/v1/payments/webhooks/momo`;
  const requestId = makeProviderOrderRef();
  const fields = {
    accessKey: MOMO_ACCESS_KEY,
    amount: String(amountVnd),
    extraData: Buffer.from(JSON.stringify({ providerRef, orderCode })).toString("base64"),
    ipnUrl,
    orderId: providerRef,
    orderInfo: `Minh Khoa ${orderCode}`,
    partnerCode: MOMO_PARTNER_CODE,
    redirectUrl: paymentReturnUrl(providerRef),
    requestId,
    requestType: "captureWallet",
  };
  const signature = signMomoRequest(fields, MOMO_SECRET_KEY);
  let response: Response;
  try {
    response = await fetch(config.MOMO_API_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...fields, lang: "vi", autoCapture: true, signature }),
      signal: AbortSignal.timeout(10_000),
    });
  } catch {
    throw new AppError(502, "MOMO_UNREACHABLE", "Không kết nối được MoMo. Vui lòng thử lại.");
  }
  const result = await response.json().catch(() => null) as
    | { resultCode?: number; payUrl?: string }
    | null;
  if (!response.ok || result?.resultCode !== 0 || !result.payUrl) {
    throw new AppError(502, "MOMO_CREATE_FAILED", "MoMo không thể tạo liên kết thanh toán.");
  }
  return { checkoutUrl: result.payUrl };
}

async function recordPaymentEvent(paymentId: string, event: PaymentEvent): Promise<boolean> {
  return prisma.$transaction(async (transaction) => {
    const inserted = await transaction.paymentTransaction.createMany({
      data: [{
        paymentId,
        providerEventId: event.eventId,
        eventType: event.eventType,
        amountVnd: event.amountVnd,
        signatureValid: true,
        payload: event.payload,
      }],
      skipDuplicates: true,
    });
    if (inserted.count === 0) return true;

    const payment = await transaction.payment.findUniqueOrThrow({
      where: { id: paymentId },
      include: { order: true },
    });
    if (event.amountVnd !== payment.amountVnd) {
      await transaction.paymentTransaction.updateMany({
        where: { paymentId, providerEventId: event.eventId },
        data: { eventType: "AMOUNT_MISMATCH" },
      });
      return false;
    }

    if (!event.successful) {
      await transaction.payment.updateMany({
        where: { id: paymentId, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.FAILED },
      });
      return true;
    }

    const paymentUpdated = await transaction.payment.updateMany({
      where: { id: paymentId, status: { in: [PaymentStatus.PENDING, PaymentStatus.FAILED, PaymentStatus.EXPIRED] } },
      data: { status: PaymentStatus.PAID, paidAt: new Date() },
    });
    if (paymentUpdated.count === 0) return true;

    if (payment.order.status === OrderStatus.PENDING_PAYMENT) {
      await transaction.order.update({
        where: { id: payment.orderId },
        data: { status: OrderStatus.CONFIRMED },
      });
      await transaction.orderStatusLog.create({
        data: {
          orderId: payment.orderId,
          fromStatus: OrderStatus.PENDING_PAYMENT,
          toStatus: OrderStatus.CONFIRMED,
          reason: `Thanh toán ${payment.provider} đã được xác nhận qua webhook`,
        },
      });
    } else {
      await transaction.refund.create({
        data: {
          paymentId,
          amountVnd: payment.amountVnd,
          reason: "Thanh toán đến sau khi đơn đã được xác nhận/hủy; cần đối soát và hoàn tiền.",
          requestedById: "system",
        },
      });
    }
    return true;
  });
}

function queryStringRecord(query: string): Record<string, string> {
  return Object.fromEntries(new URLSearchParams(query));
}

router.post(
  "/webhooks/payos",
  asyncHandler(async (request, response) => {
    const parsed = payosWebhookSchema.safeParse(request.body);
    if (!parsed.success) throw new AppError(400, "INVALID_PAYOS_WEBHOOK", "Dữ liệu webhook PayOS không hợp lệ.");
    if (!config.PAYOS_CHECKSUM_KEY) providerUnavailable(PaymentProvider.PAYOS);
    const { data, signature } = parsed.data;
    if (!verifyPayosSignature(data, config.PAYOS_CHECKSUM_KEY, signature)) {
      throw new AppError(401, "INVALID_PAYMENT_SIGNATURE", "Chữ ký webhook PayOS không hợp lệ.");
    }
    const orderRef = String(data.orderCode ?? "");
    const payment = await prisma.payment.findFirst({
      where: { provider: PaymentProvider.PAYOS, providerOrderRef: orderRef },
    });
    if (!payment) throw new AppError(404, "PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch PayOS.");
    const amountVnd = Number(data.amount);
    if (!Number.isSafeInteger(amountVnd) || amountVnd < 0) {
      throw new AppError(400, "INVALID_PAYMENT_AMOUNT", "Số tiền webhook PayOS không hợp lệ.");
    }
    const payload = jsonPayload({
      orderCode: orderRef,
      amount: amountVnd,
      reference: typeof data.reference === "string" ? data.reference : undefined,
      code: typeof data.code === "string" ? data.code : undefined,
      transactionDateTime: typeof data.transactionDateTime === "string" ? data.transactionDateTime : undefined,
    });
    const accepted = await recordPaymentEvent(payment.id, {
      eventId: String(data.reference ?? digestEvent(payload)),
      eventType: "PAYOS_WEBHOOK",
      amountVnd,
      successful: data.code === "00" && parsed.data.success !== false,
      payload,
    });
    if (!accepted) throw new AppError(400, "PAYMENT_AMOUNT_MISMATCH", "Số tiền webhook PayOS không khớp đơn hàng.");
    response.json({ success: true });
  }),
);

router.get(
  "/webhooks/vnpay",
  asyncHandler(async (request, response) => {
    const { VNPAY_HASH_SECRET } = config;
    if (!VNPAY_HASH_SECRET) providerUnavailable(PaymentProvider.VNPAY);
    const params = queryStringRecord(request.originalUrl.split("?")[1] ?? "");
    const signature = params.vnp_SecureHash ?? "";
    if (!verifyVnpaySignature(params, VNPAY_HASH_SECRET, signature)) {
      response.status(200).json({ RspCode: "97", Message: "Invalid signature" });
      return;
    }
    const payment = await prisma.payment.findFirst({
      where: { provider: PaymentProvider.VNPAY, providerOrderRef: params.vnp_TxnRef },
    });
    if (!payment) {
      response.status(200).json({ RspCode: "01", Message: "Order not found" });
      return;
    }
    const rawAmount = Number(params.vnp_Amount);
    const amountVnd = rawAmount / 100;
    if (!Number.isSafeInteger(amountVnd)) {
      response.status(200).json({ RspCode: "04", Message: "Invalid amount" });
      return;
    }
    const payload = jsonPayload({
      txnRef: params.vnp_TxnRef,
      transactionNo: params.vnp_TransactionNo,
      amount: amountVnd,
      responseCode: params.vnp_ResponseCode,
      transactionStatus: params.vnp_TransactionStatus,
      payDate: params.vnp_PayDate,
    });
    const accepted = await recordPaymentEvent(payment.id, {
      eventId: params.vnp_TransactionNo || digestEvent(payload),
      eventType: "VNPAY_IPN",
      amountVnd,
      successful: params.vnp_ResponseCode === "00" && params.vnp_TransactionStatus === "00",
      payload,
    });
    if (!accepted) {
      response.status(200).json({ RspCode: "04", Message: "Invalid amount" });
      return;
    }
    response.status(200).json({ RspCode: "00", Message: "Confirm Success" });
  }),
);

router.post(
  "/webhooks/momo",
  asyncHandler(async (request, response) => {
    const parsed = momoWebhookSchema.safeParse(request.body);
    if (!parsed.success) {
      response.status(400).json({ resultCode: 1, message: "Invalid webhook payload" });
      return;
    }
    const { MOMO_SECRET_KEY, MOMO_ACCESS_KEY, MOMO_PARTNER_CODE } = config;
    if (!MOMO_SECRET_KEY || !MOMO_ACCESS_KEY || !MOMO_PARTNER_CODE) {
      response.status(503).json({ resultCode: 1, message: "Payment provider is not configured" });
      return;
    }
    const data = parsed.data;
    if (
      data.accessKey !== MOMO_ACCESS_KEY ||
      data.partnerCode !== MOMO_PARTNER_CODE ||
      !verifyMomoSignature(data, MOMO_SECRET_KEY, data.signature)
    ) {
      response.status(401).json({ resultCode: 97, message: "Invalid signature" });
      return;
    }
    const payment = await prisma.payment.findFirst({
      where: { provider: PaymentProvider.MOMO, providerOrderRef: data.orderId },
    });
    if (!payment) {
      response.status(404).json({ resultCode: 1, message: "Payment not found" });
      return;
    }
    const amountVnd = Number(data.amount);
    if (!Number.isSafeInteger(amountVnd) || amountVnd < 0) {
      response.status(400).json({ resultCode: 1, message: "Invalid amount" });
      return;
    }
    const payload = jsonPayload({
      orderId: data.orderId,
      transId: data.transId,
      amount: amountVnd,
      resultCode: data.resultCode,
      responseTime: data.responseTime,
    });
    const accepted = await recordPaymentEvent(payment.id, {
      eventId: data.transId || digestEvent(payload),
      eventType: "MOMO_IPN",
      amountVnd,
      successful: data.resultCode === "0",
      payload,
    });
    if (!accepted) {
      response.status(400).json({ resultCode: 1, message: "Invalid amount" });
      return;
    }
    response.json({ resultCode: 0, message: "Successful" });
  }),
);

router.use(authenticate, requireCsrf);

router.post(
  "/orders/:code/intent",
  asyncHandler(async (request, response) => {
    const { code } = z.object({ code: z.string().min(1).max(50) }).parse(request.params);
    const { provider } = intentSchema.parse(request.body);
    const order = await prisma.order.findFirst({
      where: { code, userId: request.auth!.userId },
      include: { payments: { orderBy: { createdAt: "desc" }, take: 1 } },
    });
    if (!order) throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng.");
    if (order.paymentMethod !== "ONLINE" || order.status !== OrderStatus.PENDING_PAYMENT) {
      throw new AppError(409, "ORDER_NOT_PAYABLE", "Đơn hàng hiện không thể thanh toán.");
    }
    const expiresAt = expiryTime(order.createdAt);
    if (expiresAt.getTime() <= Date.now()) {
      await prisma.$transaction([
        prisma.order.update({
          where: { id: order.id },
          data: { status: OrderStatus.CANCELLED, cancelReason: "Hết hạn thanh toán sau 15 phút." },
        }),
        prisma.orderStatusLog.create({
          data: {
            orderId: order.id,
            fromStatus: OrderStatus.PENDING_PAYMENT,
            toStatus: OrderStatus.CANCELLED,
            reason: "Hết hạn thanh toán sau 15 phút.",
          },
        }),
      ]);
      throw new AppError(410, "PAYMENT_EXPIRED", "Đơn hàng đã hết hạn thanh toán.");
    }

    const currentPayment = order.payments[0];
    if (currentPayment?.status === PaymentStatus.PENDING && currentPayment.expiresAt > new Date()) {
      if (currentPayment.provider !== provider) {
        throw new AppError(409, "PAYMENT_ATTEMPT_ACTIVE", "Đơn hàng đã có một giao dịch thanh toán đang chờ.");
      }
      if (currentPayment.checkoutUrl) {
        response.json({ payment: currentPayment });
        return;
      }
    }

    await prisma.payment.updateMany({
      where: { orderId: order.id, status: PaymentStatus.PENDING },
      data: { status: PaymentStatus.EXPIRED },
    });
    const providerOrderRef =
      provider === PaymentProvider.PAYOS ? makePayosOrderCode() : makeProviderOrderRef();
    const payment = await prisma.payment.create({
      data: {
        orderId: order.id,
        provider,
        providerOrderRef,
        amountVnd: order.totalVnd,
        expiresAt,
      },
    });

    try {
      const { fullName, email } = await prisma.user.findUniqueOrThrow({
        where: { id: request.auth!.userId },
        select: { fullName: true, email: true },
      });
      getPublicApiUrl();
      const intent =
        provider === PaymentProvider.PAYOS
          ? await payosIntent(order.totalVnd, providerOrderRef, fullName, email, expiresAt)
          : provider === PaymentProvider.VNPAY
            ? vnpayIntent(order.totalVnd, providerOrderRef, request.ip || "127.0.0.1", expiresAt)
            : await momoIntent(order.totalVnd, providerOrderRef, order.code);
      const updated = await prisma.payment.update({
        where: { id: payment.id },
        data: { checkoutUrl: intent.checkoutUrl, qrCode: "qrCode" in intent ? intent.qrCode ?? null : null },
      });
      response.status(201).json({ payment: updated });
    } catch (error) {
      await prisma.payment.updateMany({
        where: { id: payment.id, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.FAILED },
      });
      throw error;
    }
  }),
);

router.get(
  "/by-reference/:reference",
  asyncHandler(async (request, response) => {
    const { reference } = z.object({ reference: z.string().min(1).max(64) }).parse(request.params);
    const payment = await prisma.payment.findFirst({
      where: { providerOrderRef: reference, order: { userId: request.auth!.userId } },
      select: {
        providerOrderRef: true,
        provider: true,
        amountVnd: true,
        status: true,
        expiresAt: true,
        paidAt: true,
        order: { select: { code: true, status: true } },
      },
    });
    if (!payment) throw new AppError(404, "PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch thanh toán.");
    response.json({ payment });
  }),
);

export default router;
