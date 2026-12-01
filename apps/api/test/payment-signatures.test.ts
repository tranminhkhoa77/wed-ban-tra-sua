import assert from "node:assert/strict";
import test from "node:test";
import {
  equalHexSignature,
  signMomoRequest,
  signMomoResponse,
  signPayosData,
  signVnpayData,
  verifyMomoSignature,
  verifyPayosSignature,
  verifyVnpaySignature,
} from "../src/services/payment-signatures";

test("PayOS signatures reject modified webhook data", () => {
  const data = { amount: 39000, orderCode: 12345, description: "MK12345" };
  const signature = signPayosData(data, "checksum-secret");

  assert.equal(verifyPayosSignature(data, "checksum-secret", signature), true);
  assert.equal(verifyPayosSignature({ ...data, amount: 1 }, "checksum-secret", signature), false);
});

test("VNPAY signature covers sorted payment parameters only", () => {
  const data = {
    vnp_Amount: "3900000",
    vnp_TxnRef: "MK12345",
    vnp_ResponseCode: "00",
  };
  const signature = signVnpayData(data, "vnp-secret");

  assert.equal(verifyVnpaySignature({ ...data, vnp_SecureHash: signature }, "vnp-secret", signature), true);
  assert.equal(verifyVnpaySignature({ ...data, vnp_Amount: "1" }, "vnp-secret", signature), false);
});

test("MoMo signatures distinguish create requests from callback results", () => {
  const request = {
    accessKey: "access",
    amount: "39000",
    extraData: "",
    ipnUrl: "https://example.test/ipn",
    orderId: "MK12345",
    orderInfo: "Minh Khoa order",
    partnerCode: "partner",
    redirectUrl: "https://example.test/return",
    requestId: "request",
    requestType: "captureWallet",
  };
  const response = {
    accessKey: request.accessKey,
    amount: request.amount,
    extraData: request.extraData,
    message: "Successful.",
    orderId: request.orderId,
    orderInfo: request.orderInfo,
    orderType: "momo_wallet",
    partnerCode: request.partnerCode,
    payType: "qr",
    requestId: request.requestId,
    responseTime: "1710000000000",
    resultCode: "0",
    transId: "transaction",
  };
  const requestSignature = signMomoRequest(request, "momo-secret");
  const responseSignature = signMomoResponse(response, "momo-secret");

  assert.equal(equalHexSignature(requestSignature, requestSignature), true);
  assert.equal(equalHexSignature(requestSignature, responseSignature), false);
  assert.equal(verifyMomoSignature(response, "momo-secret", responseSignature), true);
  assert.equal(verifyMomoSignature({ ...response, amount: "1" }, "momo-secret", responseSignature), false);
});
