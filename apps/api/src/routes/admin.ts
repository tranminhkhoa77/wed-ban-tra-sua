import {
  CodSettlementStatus,
  DeliveryStatus,
  FulfillmentType,
  OrderStatus,
  PaymentStatus,
  Prisma,
  RefundStatus,
  ShipperApprovalStatus,
  ShipperAvailability,
  UserRole,
} from "@prisma/client";
import { Router } from "express";
import { z } from "zod";
import { AppError } from "../errors";
import { asyncHandler } from "../middleware/async-handler";
import { authenticate, requireRoles } from "../middleware/auth";
import { requireCsrf } from "../middleware/csrf";
import { prisma } from "../prisma";
import { allowedAdminOrderTransitions } from "../services/admin-order-transitions";
import { runDeliveryDispatchCycle } from "../services/delivery-dispatch";

const router = Router();
const staffRoles = [UserRole.ADMIN, UserRole.STAFF];
const activeDeliveryStatuses = [
  DeliveryStatus.OFFERED,
  DeliveryStatus.ACCEPTED,
  DeliveryStatus.ARRIVED_AT_STORE,
  DeliveryStatus.PICKED_UP,
  DeliveryStatus.IN_DELIVERY,
];

router.use(authenticate, requireRoles(...staffRoles));

function vietnamDayStart(date = new Date()): Date {
  const vietnamNow = new Date(date.getTime() + 7 * 60 * 60 * 1000);
  return new Date(
    Date.UTC(vietnamNow.getUTCFullYear(), vietnamNow.getUTCMonth(), vietnamNow.getUTCDate()) -
      7 * 60 * 60 * 1000,
  );
}

function vietnamDateKey(date: Date): string {
  return new Date(date.getTime() + 7 * 60 * 60 * 1000).toISOString().slice(0, 10);
}

router.get(
  "/dashboard",
  asyncHandler(async (_request, response) => {
    const now = new Date();
    const todayStart = vietnamDayStart(now);
    const weekStart = new Date(todayStart.getTime() - 6 * 24 * 60 * 60 * 1000);
    const [todayOrders, todayRevenue, openOrders, cancelledOrders, pendingPayments, pendingApplications, todaySales] =
      await Promise.all([
        prisma.order.count({ where: { createdAt: { gte: todayStart } } }),
        prisma.order.aggregate({
          where: { status: OrderStatus.COMPLETED, updatedAt: { gte: todayStart } },
          _sum: { totalVnd: true },
        }),
        prisma.order.count({
          where: {
            status: {
              in: [
                OrderStatus.CONFIRMED,
                OrderStatus.PREPARING,
                OrderStatus.READY_FOR_PICKUP,
                OrderStatus.SHIPPER_ASSIGNED,
                OrderStatus.PICKED_UP,
                OrderStatus.IN_DELIVERY,
              ],
            },
          },
        }),
        prisma.order.count({
          where: { createdAt: { gte: todayStart }, status: OrderStatus.CANCELLED },
        }),
        prisma.order.count({ where: { status: OrderStatus.PENDING_PAYMENT } }),
        prisma.shipperProfile.count({ where: { approvalStatus: ShipperApprovalStatus.PENDING } }),
        prisma.order.findMany({
          where: { createdAt: { gte: weekStart } },
          select: {
            createdAt: true,
            status: true,
            totalVnd: true,
            items: { select: { productName: true, quantity: true } },
          },
          orderBy: { createdAt: "asc" },
          take: 3000,
        }),
      ]);

    const salesByDay = Array.from({ length: 7 }, (_, index) => {
      const date = new Date(weekStart.getTime() + index * 24 * 60 * 60 * 1000);
      return { date: vietnamDateKey(date), orders: 0, revenueVnd: 0 };
    });
    const salesIndex = new Map(salesByDay.map((day, index) => [day.date, index]));
    const popular = new Map<string, number>();
    for (const order of todaySales) {
      const index = salesIndex.get(vietnamDateKey(order.createdAt));
      if (index !== undefined) {
        salesByDay[index].orders += 1;
        if (order.status === OrderStatus.COMPLETED) salesByDay[index].revenueVnd += order.totalVnd;
      }
      if (order.status === OrderStatus.COMPLETED) {
        for (const item of order.items) popular.set(item.productName, (popular.get(item.productName) ?? 0) + item.quantity);
      }
    }

    response.json({
      todayOrders,
      todayRevenueVnd: todayRevenue._sum.totalVnd ?? 0,
      openOrders,
      cancelledOrders,
      pendingPayments,
      pendingApplications,
      salesByDay,
      popularItems: [...popular.entries()]
        .map(([productName, quantity]) => ({ productName, quantity }))
        .sort((left, right) => right.quantity - left.quantity)
        .slice(0, 5),
    });
  }),
);

router.get(
  "/orders",
  asyncHandler(async (request, response) => {
    const query = z
      .object({
        status: z.nativeEnum(OrderStatus).optional(),
        fulfillmentType: z.nativeEnum(FulfillmentType).optional(),
        page: z.coerce.number().int().min(1).default(1),
        limit: z.coerce.number().int().min(1).max(100).default(50),
      })
      .parse(request.query);
    const where: Prisma.OrderWhereInput = {
      ...(query.status ? { status: query.status } : {}),
      ...(query.fulfillmentType ? { fulfillmentType: query.fulfillmentType } : {}),
    };
    const [items, total] = await prisma.$transaction([
      prisma.order.findMany({
        where,
        orderBy: { createdAt: "desc" },
        skip: (query.page - 1) * query.limit,
        take: query.limit,
        include: {
          user: { select: { fullName: true, phone: true, email: true } },
          items: { include: { toppings: true } },
          payments: {
            select: {
              id: true,
              provider: true,
              amountVnd: true,
              status: true,
              refunds: { select: { amountVnd: true, status: true } },
            },
          },
          delivery: {
            select: {
              id: true,
              status: true,
              shipperProfileId: true,
              codAmountDueVnd: true,
              codCollectedVnd: true,
              shipperProfile: { select: { user: { select: { fullName: true } }, contactPhone: true } },
            },
          },
        },
      }),
      prisma.order.count({ where }),
    ]);
    response.json({ items, pagination: { page: query.page, limit: query.limit, total } });
  }),
);

router.get(
  "/kds",
  asyncHandler(async (_request, response) => {
    const items = await prisma.order.findMany({
      where: {
        status: { in: [OrderStatus.CONFIRMED, OrderStatus.PREPARING, OrderStatus.READY_FOR_PICKUP] },
      },
      orderBy: { createdAt: "asc" },
      include: {
        user: { select: { fullName: true } },
        items: { include: { toppings: true } },
      },
    });
    response.json({ items });
  }),
);

router.get(
  "/catalog",
  asyncHandler(async (_request, response) => {
    const [categories, products, toppings] = await Promise.all([
      prisma.category.findMany({ orderBy: { sortOrder: "asc" }, select: { id: true, name: true, slug: true } }),
      prisma.product.findMany({
        orderBy: [{ category: { sortOrder: "asc" } }, { sortOrder: "asc" }],
        select: {
          id: true,
          name: true,
          slug: true,
          isAvailable: true,
          category: { select: { name: true } },
          sizes: { orderBy: { priceVnd: "asc" }, select: { id: true, code: true, priceVnd: true } },
          fixedPriceVnd: true,
        },
      }),
      prisma.topping.findMany({
        orderBy: [{ priceVnd: "asc" }, { name: "asc" }],
        select: { id: true, name: true, priceVnd: true, isActive: true },
      }),
    ]);
    response.json({ categories, products, toppings });
  }),
);

router.patch(
  "/products/:productId/availability",
  requireCsrf,
  asyncHandler(async (request, response) => {
    const { productId } = z.object({ productId: z.string().min(1) }).parse(request.params);
    const { isAvailable } = z.object({ isAvailable: z.boolean() }).parse(request.body);
    const updated = await prisma.product.updateMany({ where: { id: productId }, data: { isAvailable } });
    if (updated.count !== 1) throw new AppError(404, "PRODUCT_NOT_FOUND", "Không tìm thấy món.");
    response.json({ productId, isAvailable });
  }),
);

router.patch(
  "/toppings/:toppingId/availability",
  requireCsrf,
  asyncHandler(async (request, response) => {
    const { toppingId } = z.object({ toppingId: z.string().min(1) }).parse(request.params);
    const { isActive } = z.object({ isActive: z.boolean() }).parse(request.body);
    const updated = await prisma.topping.updateMany({ where: { id: toppingId }, data: { isActive } });
    if (updated.count !== 1) throw new AppError(404, "TOPPING_NOT_FOUND", "Không tìm thấy topping.");
    response.json({ toppingId, isActive });
  }),
);

router.patch(
  "/orders/:orderId/status",
  requireCsrf,
  asyncHandler(async (request, response) => {
    const { orderId } = z.object({ orderId: z.string().min(1) }).parse(request.params);
    const input = z
      .object({ status: z.nativeEnum(OrderStatus), reason: z.string().trim().max(300).optional() })
      .parse(request.body);
    if (input.status === OrderStatus.CANCELLED && !input.reason) {
      throw new AppError(400, "CANCELLATION_REASON_REQUIRED", "Nhập lý do hủy đơn.");
    }
    const order = await prisma.order.findUnique({
      where: { id: orderId },
      include: { delivery: true, payments: true },
    });
    if (!order) throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng.");
    if (!allowedAdminOrderTransitions(order.status, order.fulfillmentType).includes(input.status)) {
      throw new AppError(409, "INVALID_ORDER_TRANSITION", "Không thể chuyển đơn sang trạng thái này.");
    }

    const updated = await prisma.$transaction(async (transaction) => {
      const changed = await transaction.order.updateMany({
        where: { id: order.id, status: order.status },
        data: { status: input.status, ...(input.status === OrderStatus.CANCELLED ? { cancelReason: input.reason } : {}) },
      });
      if (changed.count !== 1) throw new AppError(409, "ORDER_UPDATED", "Đơn vừa được cập nhật ở nơi khác.");
      await transaction.orderStatusLog.create({
        data: {
          orderId: order.id,
          actorUserId: request.auth!.userId,
          fromStatus: order.status,
          toStatus: input.status,
          reason: input.reason ?? "Cập nhật bởi nhân viên",
        },
      });

      if (input.status === OrderStatus.CANCELLED && order.delivery) {
        const cancelled = await transaction.delivery.updateMany({
          where: {
            id: order.delivery.id,
            status: { in: [DeliveryStatus.UNASSIGNED, DeliveryStatus.OFFERED, DeliveryStatus.ACCEPTED] },
          },
          data: {
            status: DeliveryStatus.CANCELLED,
            shipperProfileId: null,
            assignedAt: null,
            offerExpiresAt: null,
          },
        });
        if (cancelled.count && order.delivery.shipperProfileId) {
          await transaction.shipperProfile.updateMany({
            where: { id: order.delivery.shipperProfileId, availability: ShipperAvailability.BUSY },
            data: { availability: ShipperAvailability.ONLINE },
          });
        }
        for (const payment of order.payments.filter(
          (entry) =>
            entry.status === PaymentStatus.PAID || entry.status === PaymentStatus.PARTIALLY_REFUNDED,
        )) {
          const reserved = await transaction.refund.aggregate({
            where: { paymentId: payment.id, status: { in: ["PENDING", "SUCCEEDED"] } },
            _sum: { amountVnd: true },
          });
          const remaining = payment.amountVnd - (reserved._sum.amountVnd ?? 0);
          if (remaining > 0) {
            await transaction.refund.create({
              data: {
                paymentId: payment.id,
                amountVnd: remaining,
                reason: `Hủy đơn ${order.code}: ${input.reason}`,
                requestedById: request.auth!.userId,
              },
            });
          }
        }
      }
      return transaction.order.findUniqueOrThrow({
        where: { id: order.id },
        select: { id: true, code: true, status: true, updatedAt: true },
      });
    });
    response.json({ order: updated });
  }),
);

router.get(
  "/deliveries",
  asyncHandler(async (_request, response) => {
    const items = await prisma.delivery.findMany({
      where: { status: { in: [DeliveryStatus.UNASSIGNED, ...activeDeliveryStatuses] } },
      orderBy: { createdAt: "asc" },
      include: {
        order: {
          select: {
            code: true,
            status: true,
            totalVnd: true,
            paymentMethod: true,
            addressSnapshot: true,
            user: { select: { fullName: true, phone: true } },
            items: { select: { productName: true, quantity: true } },
          },
        },
        shipperProfile: {
          select: {
            id: true,
            contactPhone: true,
            vehiclePlate: true,
            user: { select: { fullName: true } },
            locations: {
              orderBy: { createdAt: "desc" },
              take: 1,
              select: { latitude: true, longitude: true, createdAt: true },
            },
          },
        },
      },
    });
    response.json({ items });
  }),
);

router.get(
  "/shippers/online",
  asyncHandler(async (_request, response) => {
    const items = await prisma.shipperProfile.findMany({
      where: {
        approvalStatus: ShipperApprovalStatus.APPROVED,
        availability: ShipperAvailability.ONLINE,
        deliveries: { none: { status: { in: activeDeliveryStatuses } } },
        locations: { some: { createdAt: { gte: new Date(Date.now() - 2 * 60 * 1000) } } },
      },
      orderBy: { updatedAt: "desc" },
      select: {
        id: true,
        contactPhone: true,
        vehiclePlate: true,
        user: { select: { fullName: true } },
        locations: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { latitude: true, longitude: true, createdAt: true },
        },
      },
    });
    response.json({ items });
  }),
);

router.post(
  "/deliveries/:deliveryId/assign",
  requireCsrf,
  asyncHandler(async (request, response) => {
    const { deliveryId } = z.object({ deliveryId: z.string().min(1) }).parse(request.params);
    const { shipperProfileId } = z.object({ shipperProfileId: z.string().min(1) }).parse(request.body);
    const delivery = await prisma.delivery.findUnique({
      where: { id: deliveryId },
      include: { order: true },
    });
    if (!delivery) throw new AppError(404, "DELIVERY_NOT_FOUND", "Không tìm thấy đơn giao.");
    if (
      delivery.status !== DeliveryStatus.UNASSIGNED ||
      delivery.order.status !== OrderStatus.READY_FOR_PICKUP
    ) {
      throw new AppError(409, "DELIVERY_NOT_READY", "Chỉ có thể gán shipper cho đơn đã sẵn sàng giao.");
    }

    await prisma.$transaction(async (transaction) => {
      const claimed = await transaction.shipperProfile.updateMany({
        where: {
          id: shipperProfileId,
          approvalStatus: ShipperApprovalStatus.APPROVED,
          availability: ShipperAvailability.ONLINE,
          deliveries: { none: { status: { in: activeDeliveryStatuses } } },
          locations: { some: { createdAt: { gte: new Date(Date.now() - 2 * 60 * 1000) } } },
        },
        data: { availability: ShipperAvailability.BUSY },
      });
      if (claimed.count !== 1) throw new AppError(409, "SHIPPER_UNAVAILABLE", "Shipper không online hoặc đang bận.");
      const assigned = await transaction.delivery.updateMany({
        where: { id: delivery.id, status: DeliveryStatus.UNASSIGNED },
        data: {
          shipperProfileId,
          status: DeliveryStatus.OFFERED,
          assignedAt: new Date(),
          offerExpiresAt: new Date(Date.now() + 30_000),
        },
      });
      if (assigned.count !== 1) throw new AppError(409, "DELIVERY_UPDATED", "Đơn giao vừa được phân công.");
      const orderUpdated = await transaction.order.updateMany({
        where: { id: delivery.orderId, status: OrderStatus.READY_FOR_PICKUP },
        data: { status: OrderStatus.SHIPPER_ASSIGNED },
      });
      if (orderUpdated.count !== 1) throw new AppError(409, "ORDER_UPDATED", "Đơn vừa được cập nhật ở nơi khác.");
      await transaction.orderStatusLog.create({
        data: {
          orderId: delivery.orderId,
          actorUserId: request.auth!.userId,
          fromStatus: OrderStatus.READY_FOR_PICKUP,
          toStatus: OrderStatus.SHIPPER_ASSIGNED,
          reason: "Admin phân công shipper",
        },
      });
    });
    response.status(201).json({ assigned: true, offerSeconds: 30 });
  }),
);

router.post(
  "/dispatch/run",
  requireCsrf,
  asyncHandler(async (_request, response) => {
    await runDeliveryDispatchCycle();
    response.json({ dispatched: true });
  }),
);

router.get(
  "/cod/settlements",
  asyncHandler(async (_request, response) => {
    const [profiles, settlements] = await Promise.all([
      prisma.shipperProfile.findMany({
        where: { deliveries: { some: { order: { paymentMethod: "COD" } } } },
        select: {
          id: true,
          contactPhone: true,
          vehiclePlate: true,
          user: { select: { fullName: true } },
        },
      }),
      prisma.codSettlement.findMany({
        where: { status: CodSettlementStatus.PENDING },
        orderBy: { createdAt: "asc" },
        include: { shipperProfile: { select: { user: { select: { fullName: true } }, vehiclePlate: true } } },
      }),
    ]);
    const balances = await Promise.all(
      profiles.map(async (profile) => {
        const [collected, settled] = await Promise.all([
          prisma.delivery.aggregate({
            where: {
              shipperProfileId: profile.id,
              status: DeliveryStatus.COMPLETED,
              order: { paymentMethod: "COD" },
            },
            _sum: { codCollectedVnd: true },
          }),
          prisma.codSettlement.aggregate({
            where: { shipperProfileId: profile.id, status: { in: [CodSettlementStatus.CONFIRMED, CodSettlementStatus.PENDING] } },
            _sum: { amountVnd: true },
          }),
        ]);
        return {
          shipperProfileId: profile.id,
          fullName: profile.user.fullName,
          phone: profile.contactPhone,
          vehiclePlate: profile.vehiclePlate,
          codHeldVnd: Math.max(0, (collected._sum.codCollectedVnd ?? 0) - (settled._sum.amountVnd ?? 0)),
        };
      }),
    );
    response.json({ balances, pendingSettlements: settlements });
  }),
);

router.post(
  "/cod/settlements",
  requireCsrf,
  asyncHandler(async (request, response) => {
    const input = z.object({
      shipperProfileId: z.string().min(1),
      amountVnd: z.number().int().positive(),
      note: z.string().trim().max(300).optional(),
    }).parse(request.body);
    const settlement = await prisma.$transaction(async (transaction) => {
      const [collected, settled] = await Promise.all([
        transaction.delivery.aggregate({
          where: {
            shipperProfileId: input.shipperProfileId,
            status: DeliveryStatus.COMPLETED,
            order: { paymentMethod: "COD" },
          },
          _sum: { codCollectedVnd: true },
        }),
        transaction.codSettlement.aggregate({
          where: {
            shipperProfileId: input.shipperProfileId,
            status: { in: [CodSettlementStatus.CONFIRMED, CodSettlementStatus.PENDING] },
          },
          _sum: { amountVnd: true },
        }),
      ]);
      const heldVnd = (collected._sum.codCollectedVnd ?? 0) - (settled._sum.amountVnd ?? 0);
      if (input.amountVnd > heldVnd) {
        throw new AppError(409, "SETTLEMENT_EXCEEDS_COD", "Số tiền nộp vượt quá COD shipper đang giữ.");
      }
      return transaction.codSettlement.create({
        data: {
          shipperProfileId: input.shipperProfileId,
          amountVnd: input.amountVnd,
          note: input.note,
        },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    response.status(201).json({ settlement });
  }),
);

router.patch(
  "/cod/settlements/:settlementId/confirm",
  requireRoles(UserRole.ADMIN),
  requireCsrf,
  asyncHandler(async (request, response) => {
    const { settlementId } = z.object({ settlementId: z.string().min(1) }).parse(request.params);
    const updated = await prisma.codSettlement.updateMany({
      where: { id: settlementId, status: CodSettlementStatus.PENDING },
      data: {
        status: CodSettlementStatus.CONFIRMED,
        confirmedById: request.auth!.userId,
        confirmedAt: new Date(),
      },
    });
    if (updated.count !== 1) throw new AppError(404, "SETTLEMENT_NOT_PENDING", "Không tìm thấy phiếu nộp COD đang chờ.");
    response.json({ confirmed: true });
  }),
);

router.get(
  "/refunds",
  requireRoles(UserRole.ADMIN),
  asyncHandler(async (request, response) => {
    const status = z.nativeEnum(RefundStatus).optional().parse(request.query.status);
    const items = await prisma.refund.findMany({
      where: status ? { status } : {},
      orderBy: { createdAt: "desc" },
      take: 100,
      include: {
        payment: {
          select: {
            id: true,
            provider: true,
            amountVnd: true,
            status: true,
            order: { select: { code: true, totalVnd: true, user: { select: { fullName: true } } } },
          },
        },
      },
    });
    response.json({ items });
  }),
);

router.post(
  "/payments/:paymentId/refunds",
  requireRoles(UserRole.ADMIN),
  requireCsrf,
  asyncHandler(async (request, response) => {
    const { paymentId } = z.object({ paymentId: z.string().min(1) }).parse(request.params);
    const input = z.object({ amountVnd: z.number().int().positive(), reason: z.string().trim().min(3).max(300) })
      .parse(request.body);
    const refund = await prisma.$transaction(async (transaction) => {
      const payment = await transaction.payment.findUnique({ where: { id: paymentId } });
      if (
        !payment ||
        (payment.status !== PaymentStatus.PAID && payment.status !== PaymentStatus.PARTIALLY_REFUNDED)
      ) {
        throw new AppError(404, "PAID_PAYMENT_NOT_FOUND", "Không tìm thấy giao dịch đã thanh toán để hoàn tiền.");
      }
      const reserved = await transaction.refund.aggregate({
        where: { paymentId, status: { in: [RefundStatus.PENDING, RefundStatus.SUCCEEDED] } },
        _sum: { amountVnd: true },
      });
      if (input.amountVnd > payment.amountVnd - (reserved._sum.amountVnd ?? 0)) {
        throw new AppError(409, "REFUND_EXCEEDS_PAID_AMOUNT", "Số tiền hoàn vượt quá số tiền đã thanh toán còn lại.");
      }
      return transaction.refund.create({
        data: { paymentId, amountVnd: input.amountVnd, reason: input.reason, requestedById: request.auth!.userId },
      });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    response.status(201).json({ refund, instruction: "Phiếu đang chờ. Hãy hoàn tiền tại cổng thanh toán rồi mới xác nhận kết quả ở hệ thống." });
  }),
);

router.patch(
  "/refunds/:refundId",
  requireRoles(UserRole.ADMIN),
  requireCsrf,
  asyncHandler(async (request, response) => {
    const { refundId } = z.object({ refundId: z.string().min(1) }).parse(request.params);
    const input = z.object({
      status: z.enum(["SUCCEEDED", "FAILED"]),
      providerRef: z.string().trim().max(120).optional(),
    }).parse(request.body);
    if (input.status === "SUCCEEDED" && !input.providerRef) {
      throw new AppError(400, "PROVIDER_REFERENCE_REQUIRED", "Nhập mã giao dịch hoàn tiền từ cổng thanh toán.");
    }
    const refund = await prisma.refund.findUnique({ where: { id: refundId }, include: { payment: true } });
    if (!refund || refund.status !== "PENDING") {
      throw new AppError(404, "PENDING_REFUND_NOT_FOUND", "Không tìm thấy phiếu hoàn tiền đang chờ.");
    }
    const updated = await prisma.$transaction(async (transaction) => {
      const changed = await transaction.refund.updateMany({
        where: { id: refund.id, status: "PENDING" },
        data: { status: input.status, providerRef: input.providerRef },
      });
      if (changed.count !== 1) throw new AppError(409, "REFUND_UPDATED", "Phiếu hoàn tiền vừa được cập nhật.");
      if (input.status === "SUCCEEDED") {
        const succeeded = await transaction.refund.aggregate({
          where: { paymentId: refund.paymentId, status: "SUCCEEDED" },
          _sum: { amountVnd: true },
        });
        await transaction.payment.update({
          where: { id: refund.paymentId },
          data: {
            status:
              (succeeded._sum.amountVnd ?? 0) >= refund.payment.amountVnd
                ? PaymentStatus.REFUNDED
                : PaymentStatus.PARTIALLY_REFUNDED,
          },
        });
      }
      return transaction.refund.findUniqueOrThrow({ where: { id: refund.id } });
    }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable });
    response.json({ refund: updated });
  }),
);

export default router;
