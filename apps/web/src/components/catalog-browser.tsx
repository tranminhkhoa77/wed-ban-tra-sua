"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { ProductCard } from "@/components/product-card";
import { Icon } from "@/components/icon";
import { categories, normalizeSearch, products } from "@/lib/catalog";

export function CatalogBrowser({ initialCategory = "all", initialTag = "all" }: { initialCategory?: string; initialTag?: string }) {
  const [activeCategory, setActiveCategory] = useState(initialCategory);
  const [query, setQuery] = useState("");
  const [tag, setTag] = useState(initialTag);
  const filteredProducts = useMemo(() => {
    const needle = normalizeSearch(query);
    return products.filter((product) => {
      const matchesCategory = activeCategory === "all" || product.category === activeCategory;
      const matchesQuery =
        !needle ||
        normalizeSearch(`${product.name} ${product.description} ${product.labels.join(" ")}`).includes(needle);
      const matchesTag = tag === "all" || product.labels.includes(tag);
      return matchesCategory && matchesQuery && matchesTag;
    });
  }, [activeCategory, query, tag]);

  return (
    <div className="catalog-browser">
      <div className="menu-toolbar">
        <label className="menu-search">
          <Icon name="search" size={20} />
          <input
            type="search"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Tìm món ngon, gõ không dấu vẫn ra..."
            aria-label="Tìm món trong thực đơn"
          />
          {query && <button type="button" onClick={() => setQuery("")} aria-label="Xóa tìm kiếm"><Icon name="close" size={17} /></button>}
        </label>
        <div className="menu-filter" aria-label="Lọc theo nhãn">
          {[
            ["all", "Tất cả món"],
            ["Vua Chọn", "Vua Chọn"],
            ["Hot", "Đang hot"],
            ["Mới", "Món mới"],
            ["Ít đường", "Ít đường"],
          ].map(([value, label]) => (
            <button className={tag === value ? "is-active" : ""} type="button" key={value} onClick={() => setTag(value)}>
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="category-scroller" aria-label="Danh mục thực đơn">
        <button className={activeCategory === "all" ? "is-active" : ""} onClick={() => setActiveCategory("all")} type="button">
          <span>👑</span> Tất cả
        </button>
        {categories.map((category, index) => (
          <button
            className={activeCategory === category.slug ? "is-active" : ""}
            key={category.slug}
            onClick={() => setActiveCategory(category.slug)}
            type="button"
          >
            <span>{["🧋", "🍮", "👑", "🍑", "☁️", "🍦", "☕", "🍓", "🎁"][index]}</span>
            {category.name}
          </button>
        ))}
      </div>

      <div className="catalog-result-bar">
        <p><strong>{filteredProducts.length}</strong> thức uống đang chờ bạn chọn</p>
        {(query || activeCategory !== "all" || tag !== "all") && (
          <button type="button" onClick={() => { setActiveCategory("all"); setQuery(""); setTag("all"); }}>
            Xóa bộ lọc
          </button>
        )}
      </div>

      {filteredProducts.length ? (
        <div className="product-grid">
          {filteredProducts.map((product) => <ProductCard key={product.slug} product={product} />)}
        </div>
      ) : (
        <div className="empty-state">
          <span>🧋</span>
          <h2>Chưa tìm thấy món này</h2>
          <p>Thử một từ khóa khác hoặc xem toàn bộ thực đơn nhà Vua nhé.</p>
          <button className="button button--primary" type="button" onClick={() => { setQuery(""); setActiveCategory("all"); setTag("all"); }}>
            Xem tất cả món
          </button>
        </div>
      )}
      <p className="catalog-note">Muốn tự chọn size, độ ngọt và topping? <Link href="/menu/tra-sua-vua-hoang-kim">Khám phá trang chi tiết món <Icon name="arrow" size={15} /></Link></p>
    </div>
  );
}
