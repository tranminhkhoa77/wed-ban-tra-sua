import {
  DeliveryStatus,
  FulfillmentType,
  OrderStatus,
  PaymentMethod,
  PaymentStatus,
  Prisma,
  ShipperAvailability,
} from "@prisma/client";
import { randomBytes } from "node:crypto";
import { Router } from "express";
import { z } from "zod";
import { AppError } from "../errors";
import { asyncHandler } from "../middleware/async-handler";
import { authenticate } from "../middleware/auth";
import { requireCsrf } from "../middleware/csrf";
import { prisma } from "../prisma";
import { basePriceFor, lineTotalVnd } from "../services/pricing";
import { quoteDelivery } from "../services/shipping";
import { createDeliveryOtp } from "../services/delivery-otp";

const router = Router();
const checkoutSchema = z.object({
  fulfillmentType: z.nativeEnum(FulfillmentType),
  addressId: z.string().min(1).optional(),
  paymentMethod: z.nativeEnum(PaymentMethod),
  customerNote: z.string().trim().max(500).default(""),
});
const checkoutInclude = {
  items: {
    include: {
      product: { include: { sizes: true } },
      toppings: { include: { topping: true } },
    },
  },
};

router.use(authenticate, requireCsrf);

router.post(
  "/",
  asyncHandler(async (request, response) => {
    const input = checkoutSchema.parse(request.body);
    const userId = request.auth!.userId;
    const user = await prisma.user.findUniqueOrThrow({
      where: { id: userId },
      select: { emailVerifiedAt: true },
    });
    if (!user.emailVerifiedAt) {
      throw new AppError(403, "EMAIL_NOT_VERIFIED", "Vui lòng xác minh email trước khi đặt hàng.");
    }

    const order = await prisma.$transaction(async (transaction) => {
      const cart = await transaction.cart.findUnique({ where: { userId } });
      if (!cart) throw new AppError(400, "CART_EMPTY", "Giỏ hàng đang trống.");
      await transaction.cart.update({ where: { id: cart.id }, data: { updatedAt: new Date() } });
      const fullCart = await transaction.cart.findUniqueOrThrow({
        where: { id: cart.id },
        include: checkoutInclude,
      });
      if (fullCart.items.length === 0) throw new AppError(400, "CART_EMPTY", "Giỏ hàng đang trống.");

      let address = null;
      let shippingFeeVnd = 0;
      if (input.fulfillmentType === FulfillmentType.DELIVERY) {
        if (!input.addressId) {
          throw new AppError(400, "ADDRESS_REQUIRED", "Vui lòng chọn địa chỉ giao hàng.");
        }
        address = await transaction.address.findFirst({
          where: { id: input.addressId, userId },
        });
        if (!address) throw new AppError(404, "ADDRESS_NOT_FOUND", "Không tìm thấy địa chỉ giao hàng.");
      } else if (input.addressId) {
        throw new AppError(400, "ADDRESS_NOT_ALLOWED", "Đơn đến lấy không cần địa chỉ giao hàng.");
      }

      const preparedItems = fullCart.items.map((item) => {
        if (!item.product.isAvailable) {
          throw new AppError(409, "PRODUCT_NOT_AVAILABLE", `${item.product.name} hiện đã hết hàng.`);
        }
        if (item.toppings.some((entry) => !entry.topping.isActive)) {
          throw new AppError(409, "TOPPING_NOT_AVAILABLE", "Một topping trong giỏ đã hết hàng.");
        }
        const basePrice = basePriceFor(item.product, item.sizeCode);
        const toppings = item.toppings.map((entry) => ({
          toppingId: entry.toppingId,
          nameSnapshot: entry.topping.name,
          priceSnapshotVnd: entry.topping.priceVnd,
        }));
        const toppingTotal = toppings.reduce((total, topping) => total + topping.priceSnapshotVnd, 0);
        const unitPriceVnd = basePrice + toppingTotal;
        const lineTotal = lineTotalVnd(unitPriceVnd, [], item.quantity);
        return {
          productId: item.productId,
          productName: item.product.name,
          productSizeId: item.productSizeId,
          sizeCode: item.sizeCode,
          unitPriceVnd,
          quantity: item.quantity,
          sugarPercent: item.sugarPercent,
          iceLevel: item.iceLevel,
          note: item.note,
          lineTotal,
          toppings,
        };
      });
      const subtotalVnd = preparedItems.reduce((sum, item) => sum + item.lineTotal, 0);
      if (address) {
        shippingFeeVnd = quoteDelivery(subtotalVnd, address).feeVnd;
      }
      const status =
        input.paymentMethod === PaymentMethod.COD
          ? OrderStatus.CONFIRMED
          : OrderStatus.PENDING_PAYMENT;
      const code = `MK${Date.now().toString(36).toUpperCase()}${randomBytes(3).toString("hex").toUpperCase()}`;
      const deliveryOtp = input.fulfillmentType === FulfillmentType.DELIVERY ? createDeliveryOtp() : null;
      const addressSnapshot: Prisma.InputJsonValue | undefined = address
        ? {
            recipientName: address.recipientName,
            recipientPhone: address.recipientPhone,
            city: address.city,
            district: address.district,
            ward: address.ward,
            addressLine: address.addressLine,
            latitude: address.latitude,
            longitude: address.longitude,
          }
        : undefined;

      const created = await transaction.order.create({
        data: {
          code,
          userId,
          addressId: address?.id,
          addressSnapshot,
          fulfillmentType: input.fulfillmentType,
          status,
          paymentMethod: input.paymentMethod,
          subtotalVnd,
          shippingFeeVnd,
          totalVnd: subtotalVnd + shippingFeeVnd,
          customerNote: input.customerNote,
          ...(deliveryOtp
            ? {
                delivery: {
                  create: {
                    customerId: userId,
                    deliveryFeeVnd: shippingFeeVnd,
                    codAmountDueVnd:
                      input.paymentMethod === PaymentMethod.COD ? subtotalVnd + shippingFeeVnd : 0,
                    deliveryOtpCiphertext: deliveryOtp.ciphertext,
                  },
                },
              }
            : {}),
          items: {
            create: preparedItems.map((item) => ({
              productId: item.productId,
              productSizeId: item.productSizeId,
              productName: item.productName,
              sizeCode: item.sizeCode,
              unitPriceVnd: item.unitPriceVnd,
              quantity: item.quantity,
              sugarPercent: item.sugarPercent,
              iceLevel: item.iceLevel,
              note: item.note,
              toppings: { create: item.toppings },
            })),
          },
          statusLogs: {
            create: { actorUserId: userId, toStatus: status, reason: "Khách hàng tạo đơn" },
          },
        },
        include: checkoutInclude,
      });
      await transaction.cartItem.deleteMany({ where: { cartId: cart.id } });
      return created;
    });
    response.status(201).json({ order });
  }),
);

router.get(
  "/",
  asyncHandler(async (request, response) => {
    const orders = await prisma.order.findMany({
      where: { userId: request.auth!.userId },
      orderBy: { createdAt: "desc" },
      take: 50,
      include: {
        items: { include: { toppings: true } },
        payments: {
          orderBy: { createdAt: "desc" },
          take: 1,
          select: { provider: true, status: true },
        },
      },
    });
    response.json({ items: orders });
  }),
);

router.get(
  "/:code",
  asyncHandler(async (request, response) => {
    const { code } = z.object({ code: z.string().min(1).max(50) }).parse(request.params);
    const order = await prisma.order.findFirst({
      where: { code, userId: request.auth!.userId },
      include: {
        items: { include: { toppings: true } },
        statusLogs: { orderBy: { createdAt: "asc" } },
      },
    });
    if (!order) throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng.");
    response.json({ order });
  }),
);

router.post(
  "/:code/cancel",
  asyncHandler(async (request, response) => {
    const { code } = z.object({ code: z.string().min(1).max(50) }).parse(request.params);
    const { reason } = z.object({ reason: z.string().trim().min(3).max(300) }).parse(request.body);
    const userId = request.auth!.userId;
    const order = await prisma.$transaction(async (transaction) => {
      const current = await transaction.order.findFirst({ where: { code, userId } });
      if (!current) throw new AppError(404, "ORDER_NOT_FOUND", "Không tìm thấy đơn hàng.");
      if (
        current.status !== OrderStatus.PENDING_PAYMENT &&
        current.status !== OrderStatus.CONFIRMED
      ) {
        throw new AppError(409, "ORDER_CANNOT_BE_CANCELLED", "Đơn hàng đã được chuẩn bị và không thể tự hủy.");
      }
      const updated = await transaction.order.update({
        where: { id: current.id },
        data: { status: OrderStatus.CANCELLED, cancelReason: reason },
      });
      await transaction.orderStatusLog.create({
        data: {
          orderId: current.id,
          actorUserId: userId,
          fromStatus: current.status,
          toStatus: OrderStatus.CANCELLED,
          reason,
        },
      });
      await transaction.payment.updateMany({
        where: { orderId: current.id, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.EXPIRED },
      });
      const delivery = await transaction.delivery.findUnique({
        where: { orderId: current.id },
        select: { id: true, shipperProfileId: true, status: true },
      });
      if (
        delivery &&
        (delivery.status === DeliveryStatus.UNASSIGNED ||
          delivery.status === DeliveryStatus.OFFERED ||
          delivery.status === DeliveryStatus.ACCEPTED)
      ) {
        await transaction.delivery.update({
          where: { id: delivery.id },
          data: {
            status: DeliveryStatus.CANCELLED,
            shipperProfileId: null,
            assignedAt: null,
            offerExpiresAt: null,
          },
        });
        if (delivery.shipperProfileId) {
          await transaction.shipperProfile.update({
            where: { id: delivery.shipperProfileId },
            data: { availability: ShipperAvailability.ONLINE },
          });
        }
      }
      return updated;
    });
    response.json({ order });
  }),
);

export default router;
