import { Router } from "express";
import { z } from "zod";
import { AppError } from "../errors";
import { asyncHandler } from "../middleware/async-handler";
import { authenticate } from "../middleware/auth";
import { requireCsrf } from "../middleware/csrf";
import { prisma } from "../prisma";
import { revealDeliveryOtp } from "../services/delivery-otp";
import { quoteDelivery } from "../services/shipping";

const router = Router();
router.use(authenticate);

router.post(
  "/quote",
  requireCsrf,
  asyncHandler(async (request, response) => {
    const { addressId, subtotalVnd } = z.object({
      addressId: z.string().min(1),
      subtotalVnd: z.number().int().nonnegative(),
    }).parse(request.body);
    const address = await prisma.address.findFirst({
      where: { id: addressId, userId: request.auth!.userId },
      select: { latitude: true, longitude: true },
    });
    if (!address) throw new AppError(404, "ADDRESS_NOT_FOUND", "Không tìm thấy địa chỉ giao hàng.");
    response.json(quoteDelivery(subtotalVnd, address));
  }),
);

router.get(
  "/orders/:code",
  asyncHandler(async (request, response) => {
    const { code } = z.object({ code: z.string().min(1).max(50) }).parse(request.params);
    const delivery = await prisma.delivery.findFirst({
      where: { order: { code, userId: request.auth!.userId } },
      include: {
        order: {
          select: {
            code: true,
            status: true,
            paymentMethod: true,
            totalVnd: true,
            addressSnapshot: true,
          },
        },
        shipperProfile: {
          select: {
            vehiclePlate: true,
            contactPhone: true,
            user: { select: { fullName: true, phone: true } },
            locations: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { latitude: true, longitude: true, createdAt: true },
            },
          },
        },
      },
    });
    if (!delivery) throw new AppError(404, "DELIVERY_NOT_FOUND", "Đơn hàng chưa có thông tin giao hàng.");
    response.json({
      delivery: {
        id: delivery.id,
        status: delivery.status,
        deliveryFeeVnd: delivery.deliveryFeeVnd,
        codAmountDueVnd: delivery.codAmountDueVnd,
        codCollectedVnd: delivery.codCollectedVnd,
        deliveryOtp: revealDeliveryOtp(delivery.deliveryOtpCiphertext),
        order: delivery.order,
        shipper: delivery.shipperProfile
          ? {
              fullName: delivery.shipperProfile.user.fullName,
              phone: delivery.shipperProfile.contactPhone || delivery.shipperProfile.user.phone,
              vehiclePlate: delivery.shipperProfile.vehiclePlate,
            }
          : null,
        location: delivery.shipperProfile?.locations[0] ?? null,
      },
    });
  }),
);

export default router;
