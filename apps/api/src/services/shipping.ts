import { AppError } from "../errors";
import { config } from "../config";
import { calculateDeliveryFee } from "./delivery-pricing";

export type Coordinates = { latitude: number | null; longitude: number | null };

export function haversineKm(from: Coordinates, to: Coordinates): number {
  const radians = (degrees: number) => (degrees * Math.PI) / 180;
  if (
    from.latitude === null ||
    from.longitude === null ||
    to.latitude === null ||
    to.longitude === null
  ) {
    throw new AppError(422, "DELIVERY_LOCATION_REQUIRED", "Cần tọa độ để tính phí giao hàng.");
  }
  const latitudeDelta = radians(to.latitude - from.latitude);
  const longitudeDelta = radians(to.longitude - from.longitude);
  const startLatitude = radians(from.latitude);
  const endLatitude = radians(to.latitude);
  const a =
    Math.sin(latitudeDelta / 2) ** 2 +
    Math.cos(startLatitude) * Math.cos(endLatitude) * Math.sin(longitudeDelta / 2) ** 2;
  return 6371 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function quoteDelivery(
  subtotalVnd: number,
  destination: Coordinates,
): { distanceKm: number; feeVnd: number } {
  if (
    config.STORE_LATITUDE === undefined ||
    config.STORE_LONGITUDE === undefined
  ) {
    throw new AppError(503, "DELIVERY_NOT_CONFIGURED", "Dịch vụ giao hàng chưa được cấu hình tọa độ cửa hàng.");
  }
  if (destination.latitude === null || destination.longitude === null) {
    throw new AppError(422, "DELIVERY_LOCATION_REQUIRED", "Địa chỉ cần có tọa độ để tính phí giao.");
  }

  const distanceKm = haversineKm(
    { latitude: config.STORE_LATITUDE, longitude: config.STORE_LONGITUDE },
    destination,
  );
  if (distanceKm > config.DELIVERY_MAX_KM) {
    throw new AppError(422, "OUT_OF_DELIVERY_AREA", "Địa chỉ nằm ngoài bán kính giao hàng hiện tại.");
  }
  const feeVnd = calculateDeliveryFee(subtotalVnd, distanceKm);
  return { distanceKm: Math.round(distanceKm * 100) / 100, feeVnd };
}
