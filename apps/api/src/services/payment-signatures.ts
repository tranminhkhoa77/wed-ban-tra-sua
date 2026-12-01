import { createHmac, timingSafeEqual } from "node:crypto";

function hmacHex(algorithm: "sha256" | "sha512", secret: string, value: string): string {
  return createHmac(algorithm, secret).update(value, "utf8").digest("hex");
}

export function equalHexSignature(expected: string, received: string): boolean {
  if (!/^[a-f0-9]+$/i.test(expected) || !/^[a-f0-9]+$/i.test(received)) return false;
  const expectedBuffer = Buffer.from(expected, "hex");
  const receivedBuffer = Buffer.from(received, "hex");
  return expectedBuffer.length === receivedBuffer.length && timingSafeEqual(expectedBuffer, receivedBuffer);
}

function payosCanonicalData(data: Record<string, unknown>): string {
  return Object.entries(data)
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([key, value]) => `${key}=${value == null ? "" : String(value)}`)
    .join("&");
}

export function signPayosData(data: Record<string, unknown>, checksumKey: string): string {
  return hmacHex("sha256", checksumKey, payosCanonicalData(data));
}

export function verifyPayosSignature(
  data: Record<string, unknown>,
  checksumKey: string,
  signature: string,
): boolean {
  return equalHexSignature(signPayosData(data, checksumKey), signature);
}

export function signVnpayData(data: Record<string, string>, secret: string): string {
  const query = new URLSearchParams(
    Object.entries(data)
      .filter(([key, value]) => key.startsWith("vnp_") && key !== "vnp_SecureHash" && key !== "vnp_SecureHashType" && value !== "")
      .sort(([left], [right]) => left.localeCompare(right)),
  ).toString();
  return hmacHex("sha512", secret, query);
}

export function verifyVnpaySignature(
  data: Record<string, string>,
  secret: string,
  signature: string,
): boolean {
  return equalHexSignature(signVnpayData(data, secret), signature);
}

export function signMomoRequest(
  fields: {
    accessKey: string;
    amount: string;
    extraData: string;
    ipnUrl: string;
    orderId: string;
    orderInfo: string;
    partnerCode: string;
    redirectUrl: string;
    requestId: string;
    requestType: string;
  },
  secret: string,
): string {
  const message = [
    `accessKey=${fields.accessKey}`,
    `amount=${fields.amount}`,
    `extraData=${fields.extraData}`,
    `ipnUrl=${fields.ipnUrl}`,
    `orderId=${fields.orderId}`,
    `orderInfo=${fields.orderInfo}`,
    `partnerCode=${fields.partnerCode}`,
    `redirectUrl=${fields.redirectUrl}`,
    `requestId=${fields.requestId}`,
    `requestType=${fields.requestType}`,
  ].join("&");
  return hmacHex("sha256", secret, message);
}

export function signMomoResponse(
  fields: {
    accessKey: string;
    amount: string;
    extraData: string;
    message: string;
    orderId: string;
    orderInfo: string;
    orderType: string;
    partnerCode: string;
    payType: string;
    requestId: string;
    responseTime: string;
    resultCode: string;
    transId: string;
  },
  secret: string,
): string {
  const message = [
    `accessKey=${fields.accessKey}`,
    `amount=${fields.amount}`,
    `extraData=${fields.extraData}`,
    `message=${fields.message}`,
    `orderId=${fields.orderId}`,
    `orderInfo=${fields.orderInfo}`,
    `orderType=${fields.orderType}`,
    `partnerCode=${fields.partnerCode}`,
    `payType=${fields.payType}`,
    `requestId=${fields.requestId}`,
    `responseTime=${fields.responseTime}`,
    `resultCode=${fields.resultCode}`,
    `transId=${fields.transId}`,
  ].join("&");
  return hmacHex("sha256", secret, message);
}

export function verifyMomoSignature(
  fields: Parameters<typeof signMomoResponse>[0],
  secret: string,
  signature: string,
): boolean {
  return equalHexSignature(signMomoResponse(fields, secret), signature);
}
