import { AppError } from "../errors";

export type DrinkPricing = {
  pricingType: "SIZE" | "FIXED";
  fixedPriceVnd: number | null;
  sizes: Array<{ code: string; priceVnd: number }>;
};

export function basePriceFor(product: DrinkPricing, sizeCode?: string | null): number {
  if (product.pricingType === "FIXED") {
    if (sizeCode) throw new AppError(400, "SIZE_NOT_APPLICABLE", "Món này không có tùy chọn size.");
    if (product.fixedPriceVnd === null) {
      throw new AppError(409, "PRODUCT_PRICE_MISSING", "Món chưa được cấu hình giá.");
    }
    return product.fixedPriceVnd;
  }

  if (!sizeCode) throw new AppError(400, "SIZE_REQUIRED", "Vui lòng chọn size cho món.");
  const size = product.sizes.find((candidate) => candidate.code === sizeCode);
  if (!size) throw new AppError(400, "INVALID_SIZE", "Size đã chọn không hợp lệ.");
  return size.priceVnd;
}

export function lineTotalVnd(basePriceVnd: number, toppingPricesVnd: number[], quantity: number): number {
  if (!Number.isSafeInteger(basePriceVnd) || basePriceVnd < 0) {
    throw new AppError(409, "INVALID_CATALOG_PRICE", "Giá món không hợp lệ.");
  }
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > 20) {
    throw new AppError(400, "INVALID_QUANTITY", "Số lượng phải từ 1 đến 20.");
  }
  return (basePriceVnd + toppingPricesVnd.reduce((total, price) => total + price, 0)) * quantity;
}
