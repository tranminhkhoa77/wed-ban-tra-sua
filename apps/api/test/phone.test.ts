import assert from "node:assert/strict";
import test from "node:test";
import { AppError } from "../src/errors";
import { normalizeVietnamesePhone } from "../src/services/phone";

test("normalizes Vietnamese mobile numbers to national format", () => {
  assert.equal(normalizeVietnamesePhone("+84 912 345 678"), "0912345678");
  assert.equal(normalizeVietnamesePhone("84912345678"), "0912345678");
  assert.equal(normalizeVietnamesePhone("0912-345-678"), "0912345678");
});

test("rejects invalid prefixes and lengths", () => {
  assert.throws(() => normalizeVietnamesePhone("0123456789"), (error: unknown) =>
    error instanceof AppError && error.code === "INVALID_PHONE",
  );
  assert.throws(() => normalizeVietnamesePhone("091234567"));
});
