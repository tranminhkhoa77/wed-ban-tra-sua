import { AppError } from "../errors";

const vietnamesePhonePattern = /^(?:\+?84|0)(?:3|5|7|8|9)\d{8}$/;

export function normalizeVietnamesePhone(input: string): string {
  const compact = input.trim().replace(/[\s().-]/g, "");
  if (!vietnamesePhonePattern.test(compact)) {
    throw new AppError(400, "INVALID_PHONE", "Số điện thoại Việt Nam chưa đúng định dạng.");
  }
  if (compact.startsWith("+84")) return `0${compact.slice(3)}`;
  if (compact.startsWith("84")) return `0${compact.slice(2)}`;
  return compact;
}
