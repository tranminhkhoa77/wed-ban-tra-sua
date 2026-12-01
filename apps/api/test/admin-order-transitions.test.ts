import assert from "node:assert/strict";
import test from "node:test";
import { FulfillmentType, OrderStatus } from "@prisma/client";
import { allowedAdminOrderTransitions } from "../src/services/admin-order-transitions";

test("does not allow staff to manually confirm unpaid orders", () => {
  assert.deepEqual(
    allowedAdminOrderTransitions(OrderStatus.PENDING_PAYMENT, FulfillmentType.PICKUP),
    [],
  );
});

test("allows a pickup order to complete when ready but requires a dispatch action for delivery", () => {
  assert.deepEqual(
    allowedAdminOrderTransitions(OrderStatus.READY_FOR_PICKUP, FulfillmentType.PICKUP),
    [OrderStatus.COMPLETED, OrderStatus.CANCELLED],
  );
  assert.deepEqual(
    allowedAdminOrderTransitions(OrderStatus.READY_FOR_PICKUP, FulfillmentType.DELIVERY),
    [OrderStatus.CANCELLED],
  );
});

test("only permits delivery progression after a shipper is assigned", () => {
  assert.deepEqual(
    allowedAdminOrderTransitions(OrderStatus.SHIPPER_ASSIGNED, FulfillmentType.DELIVERY),
    [OrderStatus.PICKED_UP, OrderStatus.CANCELLED],
  );
});
