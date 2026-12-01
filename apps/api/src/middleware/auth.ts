import { UserRole } from "@prisma/client";
import type { NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import { config } from "../config";
import { AppError } from "../errors";
import { prisma } from "../prisma";

declare global {
  namespace Express {
    interface Request {
      auth?: { userId: string; role: UserRole };
    }
  }
}

export async function authenticate(
  request: Request,
  _response: Response,
  next: NextFunction,
): Promise<void> {
  try {
    const bearer = request.headers.authorization?.match(/^Bearer (.+)$/i)?.[1];
    const token = request.cookies?.mk_access ?? bearer;
    if (!token) throw new AppError(401, "UNAUTHENTICATED", "Vui lòng đăng nhập để tiếp tục.");

    const payload = jwt.verify(token, config.JWT_ACCESS_SECRET);
    if (typeof payload === "string" || typeof payload.sub !== "string") {
      throw new AppError(401, "INVALID_TOKEN", "Phiên đăng nhập không hợp lệ.");
    }

    const user = await prisma.user.findUnique({
      where: { id: payload.sub },
      select: { id: true, role: true, isActive: true },
    });
    if (!user?.isActive) {
      throw new AppError(401, "ACCOUNT_UNAVAILABLE", "Tài khoản không còn hoạt động.");
    }
    request.auth = { userId: user.id, role: user.role };
    next();
  } catch (error) {
    if (error instanceof jwt.JsonWebTokenError || error instanceof jwt.TokenExpiredError) {
      next(new AppError(401, "INVALID_TOKEN", "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."));
      return;
    }
    next(error);
  }
}

export function requireRoles(...roles: UserRole[]) {
  return (request: Request, _response: Response, next: NextFunction): void => {
    if (!request.auth) {
      next(new AppError(401, "UNAUTHENTICATED", "Vui lòng đăng nhập để tiếp tục."));
      return;
    }
    if (!roles.includes(request.auth.role)) {
      next(new AppError(403, "FORBIDDEN", "Bạn không có quyền thực hiện thao tác này."));
      return;
    }
    next();
  };
}
