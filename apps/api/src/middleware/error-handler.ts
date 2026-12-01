import { Prisma } from "@prisma/client";
import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "../errors";

export const errorHandler: ErrorRequestHandler = (error: unknown, _request, response, _next) => {
  if (error instanceof AppError) {
    response.status(error.status).json({
      error: { code: error.code, message: error.message },
    });
    return;
  }

  if (error instanceof ZodError) {
    response.status(400).json({
      error: {
        code: "VALIDATION_ERROR",
        message: "Thông tin gửi lên chưa hợp lệ.",
        details: error.issues.map((issue) => ({
          field: issue.path.join("."),
          message: issue.message,
        })),
      },
    });
    return;
  }

  if (error instanceof Prisma.PrismaClientKnownRequestError) {
    if (error.code === "P2002") {
      response.status(409).json({
        error: { code: "DUPLICATE_RESOURCE", message: "Thông tin đã được sử dụng." },
      });
      return;
    }
    if (error.code === "P2025") {
      response.status(404).json({
        error: { code: "NOT_FOUND", message: "Không tìm thấy dữ liệu yêu cầu." },
      });
      return;
    }
  }

  console.error("API request failed:", error);
  response.status(500).json({
    error: { code: "INTERNAL_ERROR", message: "Đã có lỗi xảy ra. Vui lòng thử lại." },
  });
};
