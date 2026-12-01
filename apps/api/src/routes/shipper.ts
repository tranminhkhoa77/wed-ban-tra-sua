import {
  DeliveryStatus,
  OrderStatus,
  ShipperApprovalStatus,
  ShipperAvailability,
  ShipperEarningStatus,
  UserRole,
} from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { AppError } from "../errors";
import { asyncHandler } from "../middleware/async-handler";
import { authenticate, requireRoles } from "../middleware/auth";
import { requireCsrf } from "../middleware/csrf";
import { prisma } from "../prisma";
import { offerNextShipper } from "../services/delivery-dispatch";
import { encryptShipperPii, decryptShipperPii } from "../services/shipper-pii";
import { normalizeVietnamesePhone } from "../services/phone";
import { verifyDeliveryOtp } from "../services/delivery-otp";

const router = Router();
const adminRouter = Router();

const secureUrl = z
  .string()
  .url()
  .refine((value) => new URL(value).protocol === "https:", "Đường dẫn hồ sơ phải dùng HTTPS.")
  .optional()
  .or(z.literal(""));

const applicationSchema = z.object({
  contactPhone: z.string().trim().min(9).max(20),
  governmentId: z.string().trim().regex(/^\d{9}(\d{3})?$/, "CCCD/CMND chỉ gồm 9 hoặc 12 chữ số."),
  driverLicense: z.string().trim().min(8).max(20).regex(/^[A-Za-z0-9-]+$/),
  vehicleType: z.string().trim().min(2).max(40),
  vehiclePlate: z.string().trim().min(5).max(15),
  portraitUrl: secureUrl,
  idFrontUrl: secureUrl,
  idBackUrl: secureUrl,
  driverLicenseUrl: secureUrl,
  bankName: z.string().trim().min(2).max(80),
  bankAccountName: z.string().trim().min(2).max(100),
  bankAccount: z.string().trim().regex(/^\d{6,20}$/),
});

const activeDeliveryStatuses = [
  DeliveryStatus.OFFERED,
  DeliveryStatus.ACCEPTED,
  DeliveryStatus.ARRIVED_AT_STORE,
  DeliveryStatus.PICKED_UP,
  DeliveryStatus.IN_DELIVERY,
];
const requestedDeliveryStatuses = {
  ARRIVED_AT_STORE: DeliveryStatus.ARRIVED_AT_STORE,
  PICKED_UP: DeliveryStatus.PICKED_UP,
  IN_DELIVERY: DeliveryStatus.IN_DELIVERY,
  COMPLETED: DeliveryStatus.COMPLETED,
  FAILED: DeliveryStatus.FAILED,
} as const;

router.use(authenticate);

router.post(
  "/register",
  requireCsrf,
  asyncHandler(async (request, response) => {
    const input = applicationSchema.parse(request.body);
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: request.auth!.userId },
      select: { emailVerifiedAt: true },
    });
    if (!user.emailVerifiedAt) {
      throw new AppError(403, "EMAIL_NOT_VERIFIED", "Vui lòng xác minh email trước khi đăng ký shipper.");
    }
    if (await prisma.shipperProfile.findUnique({ where: { userId: request.auth!.userId } })) {
      throw new AppError(409, "SHIPPER_APPLICATION_EXISTS", "Bạn đã gửi hồ sơ đăng ký shipper.");
    }
    const profile = await prisma.shipperProfile.create({
      data: {
        userId: request.auth!.userId,
        contactPhone: normalizeVietnamesePhone(input.contactPhone),
        governmentIdCiphertext: encryptShipperPii(input.governmentId),
        driverLicenseCiphertext: encryptShipperPii(input.driverLicense),
        vehicleType: input.vehicleType,
        vehiclePlate: input.vehiclePlate.toUpperCase(),
        portraitUrl: input.portraitUrl || null,
        idFrontUrl: input.idFrontUrl || null,
        idBackUrl: input.idBackUrl || null,
        driverLicenseUrl: input.driverLicenseUrl || null,
        bankName: input.bankName,
        bankAccountName: input.bankAccountName.toUpperCase(),
        bankAccountCiphertext: encryptShipperPii(input.bankAccount),
      },
      select: {
        id: true,
        contactPhone: true,
        approvalStatus: true,
        availability: true,
        vehicleType: true,
        vehiclePlate: true,
        rejectionReason: true,
        createdAt: true,
      },
    });
    response.status(201).json({ profile });
  }),
);

router.get(
  "/me",
  asyncHandler(async (request, response) => {
    const profile = await prisma.shipperProfile.findUnique({
      where: { userId: request.auth!.userId },
      select: {
        id: true,
        contactPhone: true,
        approvalStatus: true,
        availability: true,
        vehicleType: true,
        vehiclePlate: true,
        rejectionReason: true,
        approvedAt: true,
      },
    });
    if (!profile) throw new AppError(404, "SHIPPER_PROFILE_NOT_FOUND", "Chưa có hồ sơ shipper.");
    const [earnings, codCollected, settlements] = await Promise.all([
      prisma.shipperEarning.aggregate({
        where: { shipperProfileId: profile.id, status: { in: [ShipperEarningStatus.PENDING, ShipperEarningStatus.PAYABLE] } },
        _sum: { totalVnd: true },
      }),
      prisma.delivery.aggregate({
        where: { shipperProfileId: profile.id, status: DeliveryStatus.COMPLETED },
        _sum: { codCollectedVnd: true },
      }),
      prisma.codSettlement.aggregate({
        where: { shipperProfileId: profile.id, status: "CONFIRMED" },
        _sum: { amountVnd: true },
      }),
    ]);
    response.json({
      profile,
      summary: {
        unpaidEarningsVnd: earnings._sum.totalVnd ?? 0,
        codHeldVnd: Math.max(0, (codCollected._sum.codCollectedVnd ?? 0) - (settlements._sum.amountVnd ?? 0)),
      },
    });
  }),
);

router.patch(
  "/availability",
  requireRoles(UserRole.SHIPPER),
  requireCsrf,
  asyncHandler(async (request, response) => {
    const input = z.object({
      online: z.boolean(),
      latitude: z.number().min(-90).max(90).optional(),
      longitude: z.number().min(-180).max(180).optional(),
      accuracyM: z.number().min(0).max(10_000).optional(),
    }).refine(
      (value) => (value.latitude === undefined) === (value.longitude === undefined),
      "Latitude và longitude phải được gửi cùng nhau.",
    ).parse(request.body);
    const profile = await prisma.shipperProfile.findUnique({
      where: { userId: request.auth!.userId },
      select: { id: true, approvalStatus: true, availability: true },
    });
    if (!profile || profile.approvalStatus !== ShipperApprovalStatus.APPROVED) {
      throw new AppError(403, "SHIPPER_NOT_APPROVED", "Hồ sơ chưa được Admin duyệt.");
    }
    if (input.online) {
      if (profile.availability === ShipperAvailability.BUSY) {
        throw new AppError(409, "DELIVERY_IN_PROGRESS", "Hoàn tất đơn đang giao trước khi đổi trạng thái.");
      }
      const location = await prisma.shipperLocation.findFirst({
        where: { shipperProfileId: profile.id, createdAt: { gte: new Date(Date.now() - 2 * 60 * 1000) } },
      });
      if (!location && input.latitude === undefined) {
        throw new AppError(422, "SHIPPER_LOCATION_REQUIRED", "Hãy bật quyền vị trí và gửi GPS trước khi online.");
      }
      if (!location && input.latitude !== undefined && input.longitude !== undefined) {
        await prisma.shipperLocation.create({
          data: {
            shipperProfileId: profile.id,
            latitude: input.latitude,
            longitude: input.longitude,
            accuracyM: input.accuracyM,
          },
        });
      }
    } else {
      const activeDelivery = await prisma.delivery.findFirst({
        where: { shipperProfileId: profile.id, status: { in: activeDeliveryStatuses } },
        select: { id: true },
      });
      if (activeDelivery) throw new AppError(409, "DELIVERY_IN_PROGRESS", "Không thể offline khi đang có đơn giao.");
    }
    const updated = await prisma.shipperProfile.update({
      where: { id: profile.id },
      data: { availability: input.online ? ShipperAvailability.ONLINE : ShipperAvailability.OFFLINE },
      select: { availability: true },
    });
    response.json({ availability: updated.availability });
  }),
);

router.post(
  "/location",
  requireRoles(UserRole.SHIPPER),
  requireCsrf,
  asyncHandler(async (request, response) => {
    const input = z.object({
      latitude: z.number().min(-90).max(90),
      longitude: z.number().min(-180).max(180),
      accuracyM: z.number().min(0).max(10_000).optional(),
    }).parse(request.body);
    const profile = await prisma.shipperProfile.findUnique({
      where: { userId: request.auth!.userId },
      select: { id: true, approvalStatus: true, availability: true },
    });
    if (!profile || profile.approvalStatus !== ShipperApprovalStatus.APPROVED) {
      throw new AppError(403, "SHIPPER_NOT_APPROVED", "Hồ sơ chưa được Admin duyệt.");
    }
    if (profile.availability === ShipperAvailability.OFFLINE) {
      throw new AppError(409, "SHIPPER_OFFLINE", "Bật trạng thái online trước khi chia sẻ vị trí.");
    }
    const location = await prisma.shipperLocation.create({
      data: { shipperProfileId: profile.id, ...input },
      select: { latitude: true, longitude: true, createdAt: true },
    });
    response.status(201).json({ location });
  }),
);

router.get(
  "/deliveries/current",
  requireRoles(UserRole.SHIPPER),
  asyncHandler(async (request, response) => {
    const profile = await prisma.shipperProfile.findUnique({
      where: { userId: request.auth!.userId },
      select: { id: true, approvalStatus: true },
    });
    if (!profile || profile.approvalStatus !== ShipperApprovalStatus.APPROVED) {
      throw new AppError(403, "SHIPPER_NOT_APPROVED", "Hồ sơ chưa được Admin duyệt.");
    }
    const delivery = await prisma.delivery.findFirst({
      where: { shipperProfileId: profile.id, status: { in: activeDeliveryStatuses } },
      orderBy: { createdAt: "desc" },
      include: {
        order: {
          include: {
            items: { include: { toppings: true } },
            user: { select: { fullName: true, phone: true } },
          },
        },
      },
    });
    response.json({ delivery });
  }),
);

router.post(
  "/deliveries/:deliveryId/accept",
  requireRoles(UserRole.SHIPPER),
  requireCsrf,
  asyncHandler(async (request, response) => {
    const { deliveryId } = z.object({ deliveryId: z.string().min(1) }).parse(request.params);
    const profile = await prisma.shipperProfile.findUniqueOrThrow({
      where: { userId: request.auth!.userId },
      select: { id: true, approvalStatus: true },
    });
    if (profile.approvalStatus !== ShipperApprovalStatus.APPROVED) {
      throw new AppError(403, "SHIPPER_NOT_APPROVED", "Hồ sơ chưa được Admin duyệt.");
    }
    const now = new Date();
    const accepted = await prisma.delivery.updateMany({
      where: {
        id: deliveryId,
        shipperProfileId: profile.id,
        status: DeliveryStatus.OFFERED,
        offerExpiresAt: { gt: now },
      },
      data: { status: DeliveryStatus.ACCEPTED, offerExpiresAt: null },
    });
    if (accepted.count !== 1) throw new AppError(409, "OFFER_EXPIRED", "Đơn đã hết hạn hoặc đã được xử lý.");
    response.json({ accepted: true });
  }),
);

router.post(
  "/deliveries/:deliveryId/reject",
  requireRoles(UserRole.SHIPPER),
  requireCsrf,
  asyncHandler(async (request, response) => {
    const { deliveryId } = z.object({ deliveryId: z.string().min(1) }).parse(request.params);
    const profile = await prisma.shipperProfile.findUniqueOrThrow({
      where: { userId: request.auth!.userId },
      select: { id: true, approvalStatus: true },
    });
    const delivery = await prisma.delivery.findFirst({
      where: { id: deliveryId, shipperProfileId: profile.id, status: DeliveryStatus.OFFERED },
      select: { id: true, offerExpiresAt: true },
    });
    if (!delivery || !delivery.offerExpiresAt || delivery.offerExpiresAt <= new Date()) {
      throw new AppError(409, "OFFER_EXPIRED", "Đơn đã hết hạn hoặc đã được xử lý.");
    }
    await prisma.$transaction(async (transaction) => {
      const updated = await transaction.delivery.updateMany({
        where: { id: delivery.id, shipperProfileId: profile.id, status: DeliveryStatus.OFFERED },
        data: {
          status: DeliveryStatus.UNASSIGNED,
          shipperProfileId: null,
          assignedAt: null,
          offerExpiresAt: null,
          declinedShipperIds: { push: profile.id },
        },
      });
      if (updated.count !== 1) throw new AppError(409, "OFFER_EXPIRED", "Đơn đã được xử lý.");
      await transaction.shipperProfile.update({
        where: { id: profile.id },
        data: { availability: ShipperAvailability.ONLINE },
      });
    });
    await offerNextShipper(delivery.id);
    response.json({ rejected: true });
  }),
);

router.patch(
  "/deliveries/:deliveryId/status",
  requireRoles(UserRole.SHIPPER),
  requireCsrf,
  asyncHandler(async (request, response) => {
    const input = z.object({
      status: z.enum(["ARRIVED_AT_STORE", "PICKED_UP", "IN_DELIVERY", "COMPLETED", "FAILED"]),
      deliveryOtp: z.string().regex(/^\d{4}$/).optional(),
      codCollectedVnd: z.number().int().min(0).optional(),
      failedReason: z.string().trim().min(3).max(300).optional(),
    }).parse(request.body);
    const { deliveryId } = z.object({ deliveryId: z.string().min(1) }).parse(request.params);
    const profile = await prisma.shipperProfile.findUniqueOrThrow({
      where: { userId: request.auth!.userId },
      select: { id: true, approvalStatus: true },
    });
    if (profile.approvalStatus !== ShipperApprovalStatus.APPROVED) {
      throw new AppError(403, "SHIPPER_NOT_APPROVED", "Hồ sơ chưa được Admin duyệt.");
    }
    const delivery = await prisma.delivery.findFirst({
      where: { id: deliveryId, shipperProfileId: profile.id },
      include: { order: true },
    });
    if (!delivery) throw new AppError(404, "DELIVERY_NOT_FOUND", "Không tìm thấy đơn giao.");
    const allowedNext: Record<DeliveryStatus, DeliveryStatus[]> = {
      UNASSIGNED: [],
      OFFERED: [],
      ACCEPTED: [DeliveryStatus.ARRIVED_AT_STORE, DeliveryStatus.FAILED],
      ARRIVED_AT_STORE: [DeliveryStatus.PICKED_UP, DeliveryStatus.FAILED],
      PICKED_UP: [DeliveryStatus.IN_DELIVERY, DeliveryStatus.FAILED],
      IN_DELIVERY: [DeliveryStatus.COMPLETED, DeliveryStatus.FAILED],
      COMPLETED: [],
      FAILED: [],
      CANCELLED: [],
    };
    const nextStatus = requestedDeliveryStatuses[input.status];
    if (!allowedNext[delivery.status].includes(nextStatus)) {
      throw new AppError(409, "INVALID_DELIVERY_TRANSITION", "Không thể chuyển sang trạng thái giao hàng này.");
    }
    if (nextStatus === DeliveryStatus.FAILED && !input.failedReason) {
      throw new AppError(400, "DELIVERY_FAILURE_REASON_REQUIRED", "Chọn lý do giao thất bại.");
    }
    if (nextStatus === DeliveryStatus.COMPLETED) {
      if (delivery.deliveryOtpAttempts >= 5) {
        throw new AppError(429, "DELIVERY_OTP_LOCKED", "Đã vượt số lần nhập OTP cho phép.");
      }
      if (!input.deliveryOtp || !verifyDeliveryOtp(delivery.deliveryOtpCiphertext, input.deliveryOtp)) {
        await prisma.delivery.update({
          where: { id: delivery.id },
          data: { deliveryOtpAttempts: { increment: 1 } },
        });
        throw new AppError(400, "INVALID_DELIVERY_OTP", "Mã xác nhận giao hàng không chính xác.");
      }
      if (
        delivery.order.paymentMethod === "COD" &&
        input.codCollectedVnd !== delivery.codAmountDueVnd
      ) {
        throw new AppError(400, "COD_AMOUNT_MISMATCH", "Số tiền COD đã thu phải khớp số tiền cần thu.");
      }
    }

    const orderStatusForDelivery: Partial<Record<DeliveryStatus, OrderStatus>> = {
      PICKED_UP: OrderStatus.PICKED_UP,
      IN_DELIVERY: OrderStatus.IN_DELIVERY,
      COMPLETED: OrderStatus.COMPLETED,
      FAILED: OrderStatus.DELIVERY_FAILED,
    };
    const updated = await prisma.$transaction(async (transaction) => {
      const changed = await transaction.delivery.updateMany({
        where: { id: delivery.id, shipperProfileId: profile.id, status: delivery.status },
        data: {
          status: nextStatus,
          ...(nextStatus === DeliveryStatus.PICKED_UP ? { pickedUpAt: new Date() } : {}),
          ...(nextStatus === DeliveryStatus.COMPLETED ? {
            completedAt: new Date(),
            codCollectedVnd: input.codCollectedVnd ?? 0,
          } : {}),
          ...(nextStatus === DeliveryStatus.FAILED ? { failedReason: input.failedReason } : {}),
        },
      });
      if (changed.count !== 1) throw new AppError(409, "DELIVERY_UPDATED", "Đơn giao vừa được cập nhật ở nơi khác.");
      const nextOrderStatus = orderStatusForDelivery[nextStatus];
      if (nextOrderStatus) {
        const orderChanged = await transaction.order.updateMany({
          where: { id: delivery.orderId, status: delivery.order.status },
          data: { status: nextOrderStatus },
        });
        if (orderChanged.count !== 1) throw new AppError(409, "ORDER_UPDATED", "Đơn hàng vừa được cập nhật ở nơi khác.");
        await transaction.orderStatusLog.create({
          data: {
            orderId: delivery.orderId,
            actorUserId: request.auth!.userId,
            fromStatus: delivery.order.status,
            toStatus: nextOrderStatus,
            reason: `Shipper cập nhật: ${nextStatus}`,
          },
        });
      }
      if (nextStatus === DeliveryStatus.COMPLETED) {
        await transaction.shipperEarning.create({
          data: {
            deliveryId: delivery.id,
            shipperProfileId: profile.id,
            deliveryFeeVnd: delivery.deliveryFeeVnd,
            totalVnd: delivery.deliveryFeeVnd,
            status: ShipperEarningStatus.PENDING,
          },
        });
      }
      if (nextStatus === DeliveryStatus.COMPLETED || nextStatus === DeliveryStatus.FAILED) {
        await transaction.shipperProfile.update({
          where: { id: profile.id },
          data: { availability: ShipperAvailability.ONLINE },
        });
      }
      return transaction.delivery.findUniqueOrThrow({
        where: { id: delivery.id },
        select: { id: true, status: true, completedAt: true, codCollectedVnd: true },
      });
    });
    response.json({ delivery: updated });
  }),
);

router.get(
  "/history",
  requireRoles(UserRole.SHIPPER),
  asyncHandler(async (request, response) => {
    const profile = await prisma.shipperProfile.findUniqueOrThrow({
      where: { userId: request.auth!.userId },
      select: { id: true },
    });
    const items = await prisma.delivery.findMany({
      where: { shipperProfileId: profile.id, status: { in: [DeliveryStatus.COMPLETED, DeliveryStatus.FAILED] } },
      orderBy: { updatedAt: "desc" },
      take: 100,
      include: { order: { select: { code: true, totalVnd: true, paymentMethod: true } } },
    });
    response.json({ items });
  }),
);

adminRouter.use(authenticate, requireRoles(UserRole.ADMIN, UserRole.STAFF));

adminRouter.get(
  "/applications",
  requireRoles(UserRole.ADMIN),
  asyncHandler(async (_request, response) => {
    const applications = await prisma.shipperProfile.findMany({
      where: { approvalStatus: ShipperApprovalStatus.PENDING },
      orderBy: { createdAt: "asc" },
      include: { user: { select: { id: true, fullName: true, email: true, phone: true } } },
    });
    response.json({
      items: applications.map((profile) => ({
        id: profile.id,
        user: profile.user,
        contactPhone: profile.contactPhone,
        governmentId: decryptShipperPii(profile.governmentIdCiphertext),
        driverLicense: decryptShipperPii(profile.driverLicenseCiphertext),
        vehicleType: profile.vehicleType,
        vehiclePlate: profile.vehiclePlate,
        portraitUrl: profile.portraitUrl,
        idFrontUrl: profile.idFrontUrl,
        idBackUrl: profile.idBackUrl,
        driverLicenseUrl: profile.driverLicenseUrl,
        bankName: profile.bankName,
        bankAccountName: profile.bankAccountName,
        bankAccount: decryptShipperPii(profile.bankAccountCiphertext),
        createdAt: profile.createdAt,
      })),
    });
  }),
);

adminRouter.patch(
  "/applications/:profileId",
  requireRoles(UserRole.ADMIN),
  requireCsrf,
  asyncHandler(async (request, response) => {
    const { profileId } = z.object({ profileId: z.string().min(1) }).parse(request.params);
    const input = z.object({
      decision: z.enum(["APPROVED", "REJECTED", "SUSPENDED"]),
      reason: z.string().trim().max(300).optional(),
    }).parse(request.body);
    if (input.decision === "REJECTED" && !input.reason) {
      throw new AppError(400, "REJECTION_REASON_REQUIRED", "Cần ghi lý do từ chối hồ sơ.");
    }
    const profile = await prisma.shipperProfile.findUnique({ where: { id: profileId } });
    if (!profile) throw new AppError(404, "SHIPPER_APPLICATION_NOT_FOUND", "Không tìm thấy hồ sơ.");
    if (input.decision === "SUSPENDED") {
      const activeDelivery = await prisma.delivery.findFirst({
        where: { shipperProfileId: profile.id, status: { in: activeDeliveryStatuses } },
        select: { id: true },
      });
      if (activeDelivery) throw new AppError(409, "DELIVERY_IN_PROGRESS", "Không thể khóa shipper đang giao đơn.");
    }
    const approvalStatus =
      input.decision === "APPROVED"
        ? ShipperApprovalStatus.APPROVED
        : input.decision === "REJECTED"
          ? ShipperApprovalStatus.REJECTED
          : ShipperApprovalStatus.SUSPENDED;
    const updated = await prisma.$transaction(async (transaction) => {
      const updatedProfile = await transaction.shipperProfile.update({
        where: { id: profile.id },
        data: {
          approvalStatus,
          availability: ShipperAvailability.OFFLINE,
          rejectionReason: input.decision === "REJECTED" ? input.reason : null,
          approvedAt: input.decision === "APPROVED" ? new Date() : null,
        },
        select: { id: true, approvalStatus: true, availability: true },
      });
      if (input.decision === "APPROVED") {
        await transaction.user.update({ where: { id: profile.userId }, data: { role: UserRole.SHIPPER } });
      } else if (input.decision === "REJECTED") {
        await transaction.user.update({ where: { id: profile.userId }, data: { role: UserRole.CUSTOMER } });
      }
      return updatedProfile;
    });
    response.json({ profile: updated });
  }),
);

export { adminRouter as shipperAdminRouter };
export default router;
