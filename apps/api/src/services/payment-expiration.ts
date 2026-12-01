import { OrderStatus, PaymentStatus } from "@prisma/client";
import { prisma } from "../prisma";

export async function expirePendingPayments(now = new Date()): Promise<number> {
  const cutoff = new Date(now.getTime() - 15 * 60 * 1000);
  const expiredOrders = await prisma.order.findMany({
    where: {
      paymentMethod: "ONLINE",
      status: OrderStatus.PENDING_PAYMENT,
      createdAt: { lte: cutoff },
    },
    select: { id: true },
    take: 100,
  });
  let count = 0;
  for (const order of expiredOrders) {
    const updated = await prisma.$transaction(async (transaction) => {
      const result = await transaction.order.updateMany({
        where: { id: order.id, status: OrderStatus.PENDING_PAYMENT },
        data: {
          status: OrderStatus.CANCELLED,
          cancelReason: "Hết hạn thanh toán sau 15 phút.",
        },
      });
      if (result.count === 0) return false;
      await transaction.payment.updateMany({
        where: { orderId: order.id, status: PaymentStatus.PENDING },
        data: { status: PaymentStatus.EXPIRED },
      });
      await transaction.orderStatusLog.create({
        data: {
          orderId: order.id,
          fromStatus: OrderStatus.PENDING_PAYMENT,
          toStatus: OrderStatus.CANCELLED,
          reason: "Hết hạn thanh toán sau 15 phút.",
        },
      });
      return true;
    });
    if (updated) count += 1;
  }
  return count;
}
