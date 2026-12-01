"use client";

import Link from "next/link";
import { categories, formatVnd, priceFor, type CatalogProduct } from "@/lib/catalog";
import { Icon } from "@/components/icon";
import { useCart } from "@/components/cart-context";
import { ProductImage } from "@/components/product-image";

export function ProductCard({ product }: { product: CatalogProduct }) {
  const { addItem } = useCart();
  const category = categories.find((item) => item.slug === product.category);
  const fixedPrice = "fixedPrice" in product && typeof product.fixedPrice === "number";

  return (
    <article className="product-card">
      <Link
        className="product-card__image"
        href={`/menu/${product.slug}`}
        aria-label={`Xem ${product.name}`}
      >
        <ProductImage
          slug={product.slug}
          view="main"
          alt={`${product.name} - Minh Khoa Vua Trà Sữa`}
          fill
          sizes="(max-width: 640px) 72vw, (max-width: 1024px) 42vw, 25vw"
          loading="lazy"
        />
        {product.labels[0] && (
          <span className={`product-badge ${product.labels.includes("Vua Chọn") ? "product-badge--royal" : ""}`}>
            {product.labels[0] === "Vua Chọn" && <Icon name="sparkle" size={14} />}
            {product.labels[0]}
          </span>
        )}
        <span className="product-card__quick-view" aria-hidden="true">
          <Icon name="arrow" size={18} />
        </span>
      </Link>
      <div className="product-card__content">
        <span className="product-card__category">{category?.name ?? "Món ngon nhà Vua"}</span>
        <Link className="product-card__name" href={`/menu/${product.slug}`}>
          {product.name}
        </Link>
        <div className="product-card__rating" aria-label={`Điểm đánh giá tham khảo ${product.rating.toFixed(1)} trên 5`} title="Điểm tham khảo từ dữ liệu khởi tạo">
          <Icon name="star" size={15} />
          <span>{product.rating.toFixed(1)}</span>
          <span className="product-card__calories">{product.calories} kcal</span>
        </div>
        <p className="product-card__description">{product.description}</p>
        <div className="product-card__footer">
          <div className="product-card__price">
            <strong>{formatVnd(priceFor(product, "M"))}</strong>
            {!fixedPrice && <span>/ M · {formatVnd(priceFor(product, "L"))} / L</span>}
          </div>
          <button
            className="icon-button product-card__add"
            type="button"
            aria-label={`Thêm ${product.name} vào giỏ`}
            onClick={() =>
              addItem({
                slug: product.slug,
                size: fixedPrice ? null : "M",
                sugarPercent: 100,
                iceLevel: "Vừa",
                toppingSlugs: [],
                note: "",
              })
            }
          >
            <Icon name="plus" size={19} />
          </button>
        </div>
      </div>
    </article>
  );
}
