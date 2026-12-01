import { Router } from "express";
import { z } from "zod";
import { AppError } from "../errors";
import { asyncHandler } from "../middleware/async-handler";
import { authenticate } from "../middleware/auth";
import { requireCsrf } from "../middleware/csrf";
import { prisma } from "../prisma";
import { normalizeVietnamesePhone } from "../services/phone";

const router = Router();
const addressInput = z.object({
  label: z.string().trim().min(1).max(40).default("Nhà riêng"),
  recipientName: z.string().trim().min(2).max(100),
  recipientPhone: z.string().trim().min(9).max(20),
  city: z.string().trim().min(2).max(100),
  district: z.string().trim().min(2).max(100),
  ward: z.string().trim().min(2).max(100),
  addressLine: z.string().trim().min(4).max(200),
  latitude: z.number().min(-90).max(90).nullable().optional(),
  longitude: z.number().min(-180).max(180).nullable().optional(),
  isDefault: z.boolean().default(false),
});

router.use(authenticate, requireCsrf);

router.get(
  "/",
  asyncHandler(async (request, response) => {
    const addresses = await prisma.address.findMany({
      where: { userId: request.auth!.userId },
      orderBy: [{ isDefault: "desc" }, { createdAt: "desc" }],
    });
    response.json({ items: addresses });
  }),
);

router.post(
  "/",
  asyncHandler(async (request, response) => {
    const input = addressInput.parse(request.body);
    const userId = request.auth!.userId;
    const data = {
      ...input,
      recipientPhone: normalizeVietnamesePhone(input.recipientPhone),
      userId,
    };
    const address = await prisma.$transaction(async (transaction) => {
      if (input.isDefault) {
        await transaction.address.updateMany({ where: { userId }, data: { isDefault: false } });
      }
      return transaction.address.create({ data });
    });
    response.status(201).json({ address });
  }),
);

router.patch(
  "/:addressId",
  asyncHandler(async (request, response) => {
    const { addressId } = z.object({ addressId: z.string().min(1) }).parse(request.params);
    const input = addressInput.partial().parse(request.body);
    if (Object.keys(input).length === 0) {
      throw new AppError(400, "EMPTY_UPDATE", "Vui lòng cung cấp thông tin cần cập nhật.");
    }
    const userId = request.auth!.userId;
    const data = {
      ...input,
      ...(input.recipientPhone
        ? { recipientPhone: normalizeVietnamesePhone(input.recipientPhone) }
        : {}),
    };
    const address = await prisma.$transaction(async (transaction) => {
      const current = await transaction.address.findFirst({ where: { id: addressId, userId } });
      if (!current) throw new AppError(404, "ADDRESS_NOT_FOUND", "Không tìm thấy địa chỉ.");
      if (input.isDefault) {
        await transaction.address.updateMany({ where: { userId }, data: { isDefault: false } });
      }
      return transaction.address.update({ where: { id: addressId }, data });
    });
    response.json({ address });
  }),
);

router.delete(
  "/:addressId",
  asyncHandler(async (request, response) => {
    const { addressId } = z.object({ addressId: z.string().min(1) }).parse(request.params);
    const result = await prisma.address.deleteMany({
      where: { id: addressId, userId: request.auth!.userId },
    });
    if (result.count !== 1) throw new AppError(404, "ADDRESS_NOT_FOUND", "Không tìm thấy địa chỉ.");
    response.status(204).end();
  }),
);

export default router;
