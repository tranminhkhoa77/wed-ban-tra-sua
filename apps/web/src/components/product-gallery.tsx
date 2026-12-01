"use client";

import { useState } from "react";
import { Icon } from "@/components/icon";
import { ProductImage } from "@/components/product-image";
import type { CatalogProduct } from "@/lib/catalog";

const views = [
  { key: "main", label: "Ly Vua chọn" },
  { key: "detail", label: "Cận cảnh topping" },
  { key: "lifestyle", label: "Khoảnh khắc thưởng trà" },
] as const;

export function ProductGallery({ product }: { product: CatalogProduct }) {
  const [active, setActive] = useState<(typeof views)[number]["key"]>("main");
  const [zoomed, setZoomed] = useState(false);
  return (
    <div className="product-gallery">
      <button
        className="product-gallery__main"
        type="button"
        onClick={() => setZoomed(true)}
        aria-label={`Phóng to ảnh ${product.name}`}
      >
        <ProductImage key={`${product.slug}-${active}`} slug={product.slug} view={active} alt={`${product.name} - ${views.find((view) => view.key === active)?.label}`} fill priority sizes="(max-width: 760px) 100vw, 52vw" />
        <span className="product-gallery__zoom"><Icon name="search" size={18} /> Xem ảnh lớn</span>
      </button>
      <div className="product-gallery__thumbs" role="tablist" aria-label="Thư viện ảnh sản phẩm">
        {views.map((view) => (
          <button
            className={`product-gallery__thumb${active === view.key ? " is-active" : ""}`}
            type="button"
            role="tab"
            aria-selected={active === view.key}
            key={view.key}
            onClick={() => setActive(view.key)}
          >
            <ProductImage slug={product.slug} view={view.key} alt="" fill sizes="100px" />
            <span>{view.label}</span>
          </button>
        ))}
      </div>
      {zoomed && (
        <div className="image-lightbox" role="dialog" aria-modal="true" aria-label={`Ảnh ${product.name}`}>
          <button className="image-lightbox__close" type="button" onClick={() => setZoomed(false)} aria-label="Đóng ảnh">
            <Icon name="close" size={24} />
          </button>
          <ProductImage key={`${product.slug}-${active}`} slug={product.slug} view={active} alt={product.name} width={760} height={760} unoptimized />
        </div>
      )}
    </div>
  );
}
