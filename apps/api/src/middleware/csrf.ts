import { timingSafeEqual } from "node:crypto";
import type { NextFunction, Request, Response } from "express";
import { AppError } from "../errors";

const safeMethods = new Set(["GET", "HEAD", "OPTIONS"]);

export function requireCsrf(request: Request, _response: Response, next: NextFunction): void {
  if (
    safeMethods.has(request.method) ||
    (!request.cookies?.mk_access && !request.cookies?.mk_refresh)
  ) {
    next();
    return;
  }

  const cookieToken = request.cookies.mk_csrf;
  const headerToken = request.header("x-csrf-token");
  if (
    !cookieToken ||
    !headerToken ||
    cookieToken.length !== headerToken.length ||
    !timingSafeEqual(Buffer.from(cookieToken), Buffer.from(headerToken))
  ) {
    next(new AppError(403, "CSRF_CHECK_FAILED", "Yêu cầu không vượt qua kiểm tra bảo mật."));
    return;
  }
  next();
}
