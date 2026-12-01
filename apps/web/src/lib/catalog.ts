import catalogData from "../../../../prisma/catalog.json";
import imageMap from "../../public/images/product-image-sources.json";

export type CatalogProduct = (typeof catalogData.products)[number];
export type CatalogCategory = (typeof catalogData.categories)[number];
export type CatalogTopping = (typeof catalogData.toppings)[number];
export type ProductImageView = "main" | "detail" | "lifestyle";

type MappedImage = { webp: string; fallback: string; preferred: "webp" | "fallback" };
type ProductImageEntry = { slug: string; images: Record<ProductImageView, MappedImage> };
const mappedImages = new Map(
  (imageMap as ProductImageEntry[]).map((entry) => [entry.slug, entry.images]),
);

export const products: CatalogProduct[] = catalogData.products;
export const categories: CatalogCategory[] = catalogData.categories;
export const toppings: CatalogTopping[] = catalogData.toppings;

export function getProduct(slug: string): CatalogProduct | undefined {
  return products.find((product) => product.slug === slug);
}

export function getProductImage(slug: string, view: ProductImageView = "main"): { src: string; fallback: string } {
  const mappedImage = mappedImages.get(slug)?.[view];
  if (mappedImage) {
    return {
      src: mappedImage.preferred === "webp" ? mappedImage.webp : mappedImage.fallback,
      fallback: mappedImage.fallback,
    };
  }
  const fallback = `/images/products/${slug}-${view}.svg`;
  return { src: fallback, fallback };
}

export function priceFor(product: CatalogProduct, size: "M" | "L" = "M"): number {
  if ("fixedPrice" in product && typeof product.fixedPrice === "number") {
    return product.fixedPrice;
  }
  return size === "L" ? product.l : product.m;
}

export function formatVnd(value: number): string {
  return new Intl.NumberFormat("vi-VN").format(value) + "đ";
}

export function normalizeSearch(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/đ/g, "d")
    .replace(/Đ/g, "D")
    .toLowerCase()
    .trim();
}
