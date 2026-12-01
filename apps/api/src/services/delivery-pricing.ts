export function calculateDeliveryFee(subtotalVnd: number, distanceKm: number): number {
  if (subtotalVnd >= 150_000 && distanceKm <= 3) return 0;
  return 10_000 + Math.ceil(Math.max(0, distanceKm - 2)) * 4_000;
}
