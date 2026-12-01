import assert from "node:assert/strict";
import test from "node:test";
import { calculateDeliveryFee } from "../src/services/delivery-pricing";

test("charges 10,000 VND for the first two kilometers", () => {
  assert.equal(calculateDeliveryFee(50_000, 2), 10_000);
});

test("charges each started kilometer after the first two", () => {
  assert.equal(calculateDeliveryFee(50_000, 2.01), 14_000);
  assert.equal(calculateDeliveryFee(50_000, 3.01), 18_000);
});

test("waives delivery fee for orders of at least 150,000 VND within three kilometers", () => {
  assert.equal(calculateDeliveryFee(150_000, 3), 0);
  assert.equal(calculateDeliveryFee(150_000, 3.01), 18_000);
  assert.equal(calculateDeliveryFee(149_999, 2), 10_000);
});
