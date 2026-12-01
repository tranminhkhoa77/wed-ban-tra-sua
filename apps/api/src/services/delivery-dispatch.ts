import { DeliveryStatus, OrderStatus, ShipperApprovalStatus, ShipperAvailability } from "@prisma/client";
import { config } from "../config";
import { prisma } from "../prisma";
import { haversineKm } from "./shipping";

const activeDeliveryStatuses = [
  DeliveryStatus.OFFERED,
  DeliveryStatus.ACCEPTED,
  DeliveryStatus.ARRIVED_AT_STORE,
  DeliveryStatus.PICKED_UP,
  DeliveryStatus.IN_DELIVERY,
];

export async function offerNextShipper(deliveryId: string): Promise<string | null> {
  if (config.STORE_LATITUDE === undefined || config.STORE_LONGITUDE === undefined) return null;
  const delivery = await prisma.delivery.findUnique({
    where: { id: deliveryId },
    select: {
      id: true,
      orderId: true,
      status: true,
      declinedShipperIds: true,
      order: { select: { status: true } },
    },
  });
  if (
    !delivery ||
    delivery.status !== DeliveryStatus.UNASSIGNED ||
    (delivery.order.status !== OrderStatus.READY_FOR_PICKUP &&
      delivery.order.status !== OrderStatus.SHIPPER_ASSIGNED)
  ) return null;

  const recentSince = new Date(Date.now() - 2 * 60 * 1000);
  const candidates = await prisma.shipperProfile.findMany({
    where: {
      approvalStatus: ShipperApprovalStatus.APPROVED,
      availability: ShipperAvailability.ONLINE,
      id: { notIn: delivery.declinedShipperIds },
      deliveries: { none: { status: { in: activeDeliveryStatuses } } },
      locations: { some: { createdAt: { gte: recentSince } } },
    },
    include: {
      locations: { orderBy: { createdAt: "desc" }, take: 1 },
    },
  });
  const nearest = candidates
    .filter((candidate) => candidate.locations.length > 0)
    .sort((left, right) => {
      const store = { latitude: config.STORE_LATITUDE!, longitude: config.STORE_LONGITUDE! };
      const leftLocation = left.locations[0];
      const rightLocation = right.locations[0];
      const leftDistance = haversineKm(store, leftLocation);
      const rightDistance = haversineKm(store, rightLocation);
      return leftDistance - rightDistance;
    });

  for (const candidate of nearest) {
    const assigned = await prisma.$transaction(async (transaction) => {
      const claimed = await transaction.shipperProfile.updateMany({
        where: {
          id: candidate.id,
          approvalStatus: ShipperApprovalStatus.APPROVED,
          availability: ShipperAvailability.ONLINE,
        },
        data: { availability: ShipperAvailability.BUSY },
      });
      if (claimed.count !== 1) return false;
      const deliveryUpdate = await transaction.delivery.updateMany({
        where: { id: delivery.id, status: DeliveryStatus.UNASSIGNED },
        data: {
          shipperProfileId: candidate.id,
          status: DeliveryStatus.OFFERED,
          assignedAt: new Date(),
          offerExpiresAt: new Date(Date.now() + 30_000),
        },
      });
      if (deliveryUpdate.count !== 1) {
        await transaction.shipperProfile.update({
          where: { id: candidate.id },
          data: { availability: ShipperAvailability.ONLINE },
        });
        return false;
      }
      const orderUpdated = await transaction.order.updateMany({
        where: { id: delivery.orderId, status: delivery.order.status },
        data: { status: OrderStatus.SHIPPER_ASSIGNED },
      });
      if (orderUpdated.count !== 1) {
        await transaction.delivery.update({
          where: { id: delivery.id },
          data: {
            status: DeliveryStatus.UNASSIGNED,
            shipperProfileId: null,
            assignedAt: null,
            offerExpiresAt: null,
          },
        });
        await transaction.shipperProfile.update({
          where: { id: candidate.id },
          data: { availability: ShipperAvailability.ONLINE },
        });
        return false;
      }
      if (delivery.order.status === OrderStatus.READY_FOR_PICKUP) {
        await transaction.orderStatusLog.create({
          data: {
            orderId: delivery.orderId,
            fromStatus: OrderStatus.READY_FOR_PICKUP,
            toStatus: OrderStatus.SHIPPER_ASSIGNED,
            reason: "Tự động phân công shipper",
          },
        });
      }
      return true;
    });
    if (assigned) return candidate.id;
  }
  return null;
}

export async function retryExpiredDeliveryOffers(now = new Date()): Promise<number> {
  const expired = await prisma.delivery.findMany({
    where: { status: DeliveryStatus.OFFERED, offerExpiresAt: { lte: now } },
    select: { id: true, shipperProfileId: true },
    take: 100,
  });
  let retried = 0;
  for (const delivery of expired) {
    const previousShipperId = delivery.shipperProfileId;
    if (!previousShipperId) continue;
    const reassigned = await prisma.$transaction(async (transaction) => {
      const updated = await transaction.delivery.updateMany({
        where: {
          id: delivery.id,
          status: DeliveryStatus.OFFERED,
          offerExpiresAt: { lte: now },
          shipperProfileId: previousShipperId,
        },
        data: {
          status: DeliveryStatus.UNASSIGNED,
          shipperProfileId: null,
          assignedAt: null,
          offerExpiresAt: null,
          declinedShipperIds: { push: previousShipperId },
        },
      });
      if (updated.count !== 1) return false;
      await transaction.shipperProfile.updateMany({
        where: { id: previousShipperId, availability: ShipperAvailability.BUSY },
        data: { availability: ShipperAvailability.ONLINE },
      });
      return true;
    });
    if (reassigned) {
      await offerNextShipper(delivery.id);
      retried += 1;
    }
  }
  return retried;
}

export async function dispatchUnassignedDeliveries(): Promise<number> {
  const pending = await prisma.delivery.findMany({
    where: {
      status: DeliveryStatus.UNASSIGNED,
      order: { status: { in: [OrderStatus.READY_FOR_PICKUP, OrderStatus.SHIPPER_ASSIGNED] } },
    },
    select: { id: true },
    orderBy: { createdAt: "asc" },
    take: 100,
  });
  let assigned = 0;
  for (const delivery of pending) {
    if (await offerNextShipper(delivery.id)) assigned += 1;
  }
  return assigned;
}

export async function runDeliveryDispatchCycle(): Promise<void> {
  await retryExpiredDeliveryOffers();
  await dispatchUnassignedDeliveries();
}
