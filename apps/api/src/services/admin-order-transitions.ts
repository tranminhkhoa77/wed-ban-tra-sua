import { FulfillmentType, OrderStatus } from "@prisma/client";

const transitions: Record<OrderStatus, OrderStatus[]> = {
  PENDING_PAYMENT: [],
  CONFIRMED: [OrderStatus.PREPARING, OrderStatus.CANCELLED],
  PREPARING: [OrderStatus.READY_FOR_PICKUP, OrderStatus.CANCELLED],
  READY_FOR_PICKUP: [OrderStatus.SHIPPER_ASSIGNED, OrderStatus.COMPLETED, OrderStatus.CANCELLED],
  SHIPPER_ASSIGNED: [OrderStatus.PICKED_UP, OrderStatus.CANCELLED],
  PICKED_UP: [OrderStatus.IN_DELIVERY],
  IN_DELIVERY: [OrderStatus.COMPLETED, OrderStatus.DELIVERY_FAILED],
  COMPLETED: [],
  CANCELLED: [],
  DELIVERY_FAILED: [],
  REFUNDED: [],
};

export function allowedAdminOrderTransitions(
  status: OrderStatus,
  fulfillmentType: FulfillmentType,
): OrderStatus[] {
  if (status === OrderStatus.READY_FOR_PICKUP) {
    return fulfillmentType === FulfillmentType.DELIVERY
      ? [OrderStatus.CANCELLED]
      : [OrderStatus.COMPLETED, OrderStatus.CANCELLED];
  }
  if (status === OrderStatus.SHIPPER_ASSIGNED && fulfillmentType === FulfillmentType.PICKUP) return [];
  return transitions[status];
}
