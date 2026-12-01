"use client";

import Link from "next/link";
import { useCart } from "@/components/cart-context";
import { Icon } from "@/components/icon";
import { ProductImage } from "@/components/product-image";
import { formatVnd, getProduct, priceFor, toppings } from "@/lib/catalog";

export default function CartPage() {
  const { items, subtotalVnd, updateQuantity, removeItem } = useCart();

  return (
    <>
      <section className="page-hero page-hero--compact">
        <div className="container page-hero__inner">
          <div><span className="eyebrow">GIỎ HÀNG NHÀ VUA</span><h1>Chọn xong rồi, <em>Thần dân ơi?</em></h1><p>Kiểm tra lại tuỳ chỉnh trước khi mình chuẩn bị những ly thật ngon nhé.</p></div>
          <div className="page-hero__seal" aria-hidden="true">♛</div>
        </div>
      </section>
      <section className="section cart-page">
        <div className="container">
          {items.length === 0 ? (
            <div className="empty-state">
              <span>🛍️</span>
              <h2>Giỏ hàng đang chờ món ngon</h2>
              <p>Chọn một ly hợp gu, nhà Vua sẽ giữ lại ở đây cho bạn.</p>
              <Link className="button button--primary" href="/menu">Khám phá thực đơn <Icon name="arrow" size={18} /></Link>
            </div>
          ) : (
            <div className="cart-layout">
              <div className="cart-lines">
                <div className="cart-lines__heading"><strong>{items.length} lựa chọn</strong><Link href="/menu">Tiếp tục chọn món</Link></div>
                {items.map((entry) => {
                  const product = getProduct(entry.slug);
                  if (!product) return null;
                  const toppingPrice = entry.toppingSlugs.reduce(
                    (sum, slug) => sum + (toppings.find((topping) => topping.slug === slug)?.priceVnd ?? 0),
                    0,
                  );
                  const unitPrice = priceFor(product, entry.size ?? "M") + toppingPrice;
                  return (
                    <article className="cart-line" key={entry.key}>
                      <Link className="cart-line__image" href={`/menu/${product.slug}`}>
                        <ProductImage slug={product.slug} alt={product.name} fill sizes="96px" />
                      </Link>
                      <div className="cart-line__main">
                        <div className="cart-line__title">
                          <div><Link href={`/menu/${product.slug}`}>{product.name}</Link><span>{entry.size ? `Size ${entry.size}` : "Combo"} · {entry.sugarPercent}% đường · {entry.iceLevel}</span></div>
                          <strong>{formatVnd(unitPrice * entry.quantity)}</strong>
                        </div>
                        {entry.toppingSlugs.length > 0 && (
                          <p className="cart-line__toppings">+ {entry.toppingSlugs.map((slug) => toppings.find((topping) => topping.slug === slug)?.name).filter(Boolean).join(", ")}</p>
                        )}
                        {entry.note && <p className="cart-line__note">“{entry.note}”</p>}
                        <div className="cart-line__actions">
                          <div className="quantity-control">
                            <button type="button" aria-label="Giảm số lượng" onClick={() => updateQuantity(entry.key, entry.quantity - 1)}><Icon name="minus" size={16} /></button>
                            <span>{entry.quantity}</span>
                            <button type="button" aria-label="Tăng số lượng" onClick={() => updateQuantity(entry.key, entry.quantity + 1)}><Icon name="plus" size={16} /></button>
                          </div>
                          <button className="cart-line__remove" type="button" onClick={() => removeItem(entry.key)}>Bỏ món</button>
                          <span className="cart-line__unit">{formatVnd(unitPrice)} / ly</span>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
              <aside className="cart-summary">
                <span className="eyebrow">TÓM TẮT ĐƠN</span>
                <h2>Tiệc ngon sắp bắt đầu</h2>
                <div className="cart-summary__row"><span>Tạm tính</span><strong>{formatVnd(subtotalVnd)}</strong></div>
                <div className="cart-summary__row"><span>Phí giao hàng</span><span className="cart-summary__muted">Tính ở bước đặt hàng</span></div>
                <div className="cart-summary__total"><span>Tổng món</span><strong>{formatVnd(subtotalVnd)}</strong></div>
                <Link className="button button--primary cart-summary__checkout" href="/checkout">
                  Tiếp tục đặt hàng <Icon name="arrow" size={18} />
                </Link>
                <p className="cart-summary__note">Hiện hỗ trợ đặt trước và thanh toán tiền mặt tại cửa hàng. Thanh toán trực tuyến sẽ bổ sung ở GĐ5.</p>
                <Link className="cart-summary__help" href="/menu">Cần thêm món? Quay lại thực đơn</Link>
              </aside>
            </div>
          )}
        </div>
      </section>
    </>
  );
}
