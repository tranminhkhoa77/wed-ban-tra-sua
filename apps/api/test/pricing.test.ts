import assert from "node:assert/strict";
import test from "node:test";
import { AppError } from "../src/errors";
import { basePriceFor, lineTotalVnd } from "../src/services/pricing";

test("prices a size drink with selected toppings and quantity", () => {
  const product = {
    pricingType: "SIZE" as const,
    fixedPriceVnd: null,
    sizes: [
      { code: "M", priceVnd: 32_000 },
      { code: "L", priceVnd: 42_000 },
    ],
  };
  assert.equal(basePriceFor(product, "L"), 42_000);
  assert.equal(lineTotalVnd(basePriceFor(product, "M"), [7_000, 10_000], 2), 98_000);
});

test("requires a valid drink size and rejects a size for fixed-price gifts", () => {
  const drink = { pricingType: "SIZE" as const, fixedPriceVnd: null, sizes: [] };
  const gift = { pricingType: "FIXED" as const, fixedPriceVnd: 149_000, sizes: [] };
  assert.throws(() => basePriceFor(drink), (error: unknown) =>
    error instanceof AppError && error.code === "SIZE_REQUIRED",
  );
  assert.throws(() => basePriceFor(gift, "M"), (error: unknown) =>
    error instanceof AppError && error.code === "SIZE_NOT_APPLICABLE",
  );
});

test("rejects fractional and out-of-range quantities", () => {
  assert.throws(() => lineTotalVnd(30_000, [], 0));
  assert.throws(() => lineTotalVnd(30_000, [], 1.5));
  assert.throws(() => lineTotalVnd(30_000, [], 21));
});
