"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth-context";
import { useCart } from "@/components/cart-context";
import { Icon } from "@/components/icon";
import { apiRequest } from "@/lib/api-client";
import { formatVnd, getProduct, priceFor, toppings } from "@/lib/catalog";

type ApiProduct = { id: string; slug: string };
type ApiTopping = { id: string; slug: string };
type ApiOrder = { code: string; status: string; totalVnd: number; fulfillmentType: string; paymentMethod: string };
type SavedAddress = {
  id: string;
  label: string;
  recipientName: string;
  recipientPhone: string;
  city: string;
  district: string;
  ward: string;
  addressLine: string;
  latitude: number | null;
  longitude: number | null;
};
const paymentProviderOptions = [
  { value: "PAYOS", label: "PayOS (VietQR)" },
  { value: "VNPAY", label: "VNPAY Sandbox" },
  { value: "MOMO", label: "MoMo Sandbox" },
] as const;
type PaymentProvider = (typeof paymentProviderOptions)[number]["value"];
type IceLevel = "NONE" | "LESS" | "REGULAR" | "EXTRA";
const iceLevelMap: Record<string, IceLevel> = {
  "Không đá": "NONE",
  "Ít đá": "LESS",
  Vừa: "REGULAR",
  "Nhiều đá": "EXTRA",
};

export default function CheckoutPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const { items, subtotalVnd, clearCart } = useCart();
  const [customerNote, setCustomerNote] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [order, setOrder] = useState<ApiOrder | null>(null);
  const [paymentMethod, setPaymentMethod] = useState<"COD" | "ONLINE">("COD");
  const [paymentProvider, setPaymentProvider] = useState<PaymentProvider>("PAYOS");
  const [fulfillmentType, setFulfillmentType] = useState<"PICKUP" | "DELIVERY">("PICKUP");
  const [addresses, setAddresses] = useState<SavedAddress[]>([]);
  const [addressId, setAddressId] = useState("");
  const [shippingQuote, setShippingQuote] = useState<{ distanceKm: number; feeVnd: number } | null>(null);
  const [shippingError, setShippingError] = useState("");
  const [addressDraft, setAddressDraft] = useState({
    recipientName: "",
    recipientPhone: "",
    city: "TP. Hồ Chí Minh",
    district: "Quận 12",
    ward: "",
    addressLine: "",
    latitude: "",
    longitude: "",
  });
  const [savingAddress, setSavingAddress] = useState(false);

  const resolvedItems = useMemo(
    () => items.map((item) => ({ item, product: getProduct(item.slug) })).filter(
      (entry): entry is { item: (typeof items)[number]; product: NonNullable<ReturnType<typeof getProduct>> } =>
        Boolean(entry.product),
    ),
    [items],
  );

  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/checkout");
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    void apiRequest<{ items: SavedAddress[] }>("/addresses")
      .then(({ items: savedAddresses }) => {
        setAddresses(savedAddresses);
        setAddressId(savedAddresses.find((address) => address.id)?.id ?? "");
      })
      .catch((requestError: unknown) => {
        setError(requestError instanceof Error ? requestError.message : "Không tải được địa chỉ đã lưu.");
      });
  }, [user]);

  useEffect(() => {
    if (fulfillmentType !== "DELIVERY") {
      setShippingQuote(null);
      setShippingError("");
      return;
    }
    if (!addressId) {
      setShippingQuote(null);
      setShippingError("Chọn hoặc thêm địa chỉ giao hàng để tính phí.");
      return;
    }
    let active = true;
    setShippingQuote(null);
    setShippingError("");
    void apiRequest<{ distanceKm: number; feeVnd: number }>("/shipping/quote", {
      method: "POST",
      body: { addressId, subtotalVnd },
    })
      .then((quote) => {
        if (active) setShippingQuote(quote);
      })
      .catch((quoteError: unknown) => {
        if (active) {
          setShippingError(quoteError instanceof Error ? quoteError.message : "Không tính được phí giao hàng.");
        }
      });
    return () => {
      active = false;
    };
  }, [fulfillmentType, addressId, subtotalVnd]);

  async function saveAddress() {
    setSavingAddress(true);
    setShippingError("");
    try {
      const { address } = await apiRequest<{ address: SavedAddress }>("/addresses", {
        method: "POST",
        body: {
          label: "Nhà riêng",
          recipientName: addressDraft.recipientName,
          recipientPhone: addressDraft.recipientPhone,
          city: addressDraft.city,
          district: addressDraft.district,
          ward: addressDraft.ward,
          addressLine: addressDraft.addressLine,
          latitude: addressDraft.latitude ? Number(addressDraft.latitude) : null,
          longitude: addressDraft.longitude ? Number(addressDraft.longitude) : null,
          isDefault: addresses.length === 0,
        },
      });
      setAddresses((current) => [address, ...current]);
      setAddressId(address.id);
      setAddressDraft((current) => ({ ...current, addressLine: "" }));
    } catch (saveError) {
      setShippingError(saveError instanceof Error ? saveError.message : "Không lưu được địa chỉ.");
    } finally {
      setSavingAddress(false);
    }
  }

  async function useCurrentLocation() {
    if (!navigator.geolocation) {
      setShippingError("Trình duyệt không hỗ trợ lấy tọa độ.");
      return;
    }
    try {
      const position = await new Promise<GeolocationPosition>((resolve, reject) => {
        navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15_000 });
      });
      setAddressDraft((current) => ({
        ...current,
        latitude: String(position.coords.latitude),
        longitude: String(position.coords.longitude),
      }));
      setShippingError("");
    } catch {
      setShippingError("Không lấy được tọa độ. Cấp quyền vị trí hoặc nhập tọa độ thủ công.");
    }
  }

  async function startOnlinePayment(orderCode: string) {
    const result = await apiRequest<{ payment: { checkoutUrl: string } }>(
      `/payments/orders/${encodeURIComponent(orderCode)}/intent`,
      { method: "POST", body: { provider: paymentProvider } },
    );
    clearCart();
    window.location.assign(result.payment.checkoutUrl);
  }

  async function submitOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!user || !user.emailVerified || !resolvedItems.length) return;
    if (fulfillmentType === "DELIVERY" && (!addressId || !shippingQuote || shippingError)) {
      setError(shippingError || "Vui lòng chọn địa chỉ giao hàng hợp lệ.");
      return;
    }
    setError("");
    setBusy(true);
    try {
      const [productResponse, toppingResponse] = await Promise.all([
        apiRequest<{ items: ApiProduct[] }>("/products?limit=50"),
        apiRequest<{ items: ApiTopping[] }>("/toppings"),
      ]);
      const productIds = new Map(productResponse.items.map((product) => [product.slug, product.id]));
      const toppingIds = new Map(toppingResponse.items.map((topping) => [topping.slug, topping.id]));

      await apiRequest("/cart", { method: "DELETE" });
      for (const { item } of resolvedItems) {
        const productId = productIds.get(item.slug);
        if (!productId) throw new Error(`Không tìm thấy món "${item.slug}" trong thực đơn hiện tại.`);
        const selectedToppingIds = item.toppingSlugs.map((slug) => toppingIds.get(slug));
        if (selectedToppingIds.some((id) => !id)) {
          throw new Error("Một topping trong giỏ không còn bán. Vui lòng kiểm tra và chọn lại món.");
        }
        await apiRequest("/cart/items", {
          method: "POST",
          body: {
            productId,
            ...(item.size ? { sizeCode: item.size } : {}),
            sugarPercent: item.sugarPercent,
            iceLevel: iceLevelMap[item.iceLevel] ?? "REGULAR",
            toppingIds: selectedToppingIds,
            quantity: item.quantity,
            note: item.note,
          },
        });
      }

      const result = await apiRequest<{ order: ApiOrder }>("/orders", {
        method: "POST",
        body: {
          fulfillmentType,
          ...(fulfillmentType === "DELIVERY" ? { addressId } : {}),
          paymentMethod,
          customerNote,
        },
      });
      setOrder(result.order);
      if (paymentMethod === "ONLINE") {
        await startOnlinePayment(result.order.code);
      } else {
        clearCart();
      }
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Không thể tạo đơn hàng.");
    } finally {
      setBusy(false);
    }
  }

  if (loading || (!user && !order)) {
    return <section className="account-placeholder"><div className="auth-simple-card">Đang kiểm tra phiên đăng nhập...</div></section>;
  }

  if (order) {
    if (order.paymentMethod === "ONLINE") {
      return (
        <section className="auth-page auth-page--simple">
          <div className="auth-simple-card order-success">
            <span className="order-success__icon">₫</span>
            <span className="eyebrow">ĐƠN ĐANG CHỜ THANH TOÁN</span>
            <h1>Hoàn tất thanh toán</h1>
            <p>Mã đơn <strong>{order.code}</strong>. Đơn chỉ được xác nhận sau khi cổng thanh toán gửi webhook hợp lệ.</p>
            <div className="order-success__total"><span>Tổng thanh toán</span><strong>{formatVnd(order.totalVnd)}</strong></div>
            {error && <p className="form-error" role="alert">{error}</p>}
            <button
              className="button button--primary auth-submit"
              disabled={busy}
              onClick={() => {
                setError("");
                setBusy(true);
                void startOnlinePayment(order.code)
                  .catch((paymentError: unknown) => setError(paymentError instanceof Error ? paymentError.message : "Không thể khởi tạo thanh toán."))
                  .finally(() => setBusy(false));
              }}
              type="button"
            >
              {busy ? "Đang kết nối cổng thanh toán..." : "Thanh toán lại"}
              {!busy && <Icon name="arrow" size={18} />}
            </button>
            <Link className="button button--secondary auth-submit" href="/account">Theo dõi đơn hàng</Link>
          </div>
        </section>
      );
    }
    return (
      <section className="auth-page auth-page--simple">
        <div className="auth-simple-card order-success">
          <span className="order-success__icon">✓</span>
          <span className="eyebrow">NHÀ VUA ĐÃ NHẬN ĐƠN</span>
          <h1>Đặt món thành công!</h1>
          <p>Mã đơn <strong>{order.code}</strong>. {order.fulfillmentType === "PICKUP" ? "Đến lấy tại cửa hàng, thanh toán khi nhận món." : "Đơn giao hàng đã được gửi đến cửa hàng."}</p>
          <div className="order-success__total"><span>Tổng thanh toán</span><strong>{formatVnd(order.totalVnd)}</strong></div>
          <Link className="button button--primary auth-submit" href="/account">Xem đơn hàng của tôi <Icon name="arrow" size={18} /></Link>
          <Link className="auth-simple-link" href="/menu">Tiếp tục xem thực đơn</Link>
        </div>
      </section>
    );
  }

  if (!user) return null;

  if (!user.emailVerified) {
    return (
      <section className="auth-page auth-page--simple">
        <div className="auth-simple-card">
          <span className="account-placeholder__crown">✉</span>
          <span className="eyebrow">XÁC MINH ĐỂ BẢO VỆ ĐƠN HÀNG</span>
          <h1>Xác minh email trước khi đặt</h1>
          <p>Gửi mã xác minh tới <strong>{user.email}</strong>, sau đó quay lại để hoàn tất đơn.</p>
          <Link className="button button--primary auth-submit" href={`/verify-email?email=${encodeURIComponent(user.email)}`}>Đi xác minh email <Icon name="arrow" size={18} /></Link>
        </div>
      </section>
    );
  }

  if (!resolvedItems.length) {
    return (
      <section className="auth-page auth-page--simple">
        <div className="auth-simple-card">
          <span className="account-placeholder__crown">🛍️</span>
          <h1>Giỏ hàng đang trống</h1>
          <p>Chọn món trước rồi quay lại đặt hàng nhé.</p>
          <Link className="button button--primary auth-submit" href="/menu">Xem thực đơn <Icon name="arrow" size={18} /></Link>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="page-hero page-hero--compact">
        <div className="container page-hero__inner">
          <div><span className="eyebrow">BƯỚC CUỐI CÙNG</span><h1>Hoàn tất <em>đơn ngon</em></h1><p>Chào {user.fullName}, kiểm tra đơn và xác nhận với nhà Vua.</p></div>
          <div className="page-hero__seal" aria-hidden="true">♛</div>
        </div>
      </section>
      <section className="section checkout-page">
        <div className="container checkout-layout">
          <form className="checkout-form" onSubmit={submitOrder}>
            <section className="checkout-panel">
              <span className="checkout-step">01</span>
              <div><h2>Nhận món</h2><p>Chọn cách bạn muốn thưởng thức.</p></div>
              <div className="fulfillment-options">
                <label className={`fulfillment-option${fulfillmentType === "PICKUP" ? " is-selected" : ""}`}>
                  <input type="radio" name="fulfillment" value="PICKUP" checked={fulfillmentType === "PICKUP"} onChange={() => setFulfillmentType("PICKUP")} />
                  <span className="fulfillment-option__icon">♙</span>
                  <span><strong>Đến lấy tại cửa hàng</strong><small>[Số nhà, đường, phường], Quận 12 · 7:00–22:00</small></span>
                  <span className={`fulfillment-option__radio${fulfillmentType === "PICKUP" ? " is-checked" : ""}`} />
                </label>
                <label className={`fulfillment-option${fulfillmentType === "DELIVERY" ? " is-selected" : ""}`}>
                  <input type="radio" name="fulfillment" value="DELIVERY" checked={fulfillmentType === "DELIVERY"} onChange={() => setFulfillmentType("DELIVERY")} />
                  <span className="fulfillment-option__icon">⌖</span>
                  <span><strong>Giao tận nơi</strong><small>Phí ship và phạm vi sẽ được kiểm tra theo tọa độ đã lưu.</small></span>
                  <span className={`fulfillment-option__radio${fulfillmentType === "DELIVERY" ? " is-checked" : ""}`} />
                </label>
              </div>
              {fulfillmentType === "DELIVERY" && (
                <div className="checkout-address">
                  <label className="form-field">
                    <span>Chọn địa chỉ đã lưu</span>
                    <select value={addressId} onChange={(event) => setAddressId(event.target.value)}>
                      <option value="">Chọn địa chỉ giao</option>
                      {addresses.map((savedAddress) => (
                        <option key={savedAddress.id} value={savedAddress.id}>
                          {savedAddress.label} · {savedAddress.addressLine}, {savedAddress.ward}, {savedAddress.district}
                        </option>
                      ))}
                    </select>
                  </label>
                  <details className="checkout-address__new">
                    <summary>Thêm địa chỉ giao mới</summary>
                    <div className="checkout-address__grid">
                      <label className="form-field"><span>Người nhận</span><input value={addressDraft.recipientName} onChange={(event) => setAddressDraft({ ...addressDraft, recipientName: event.target.value })} /></label>
                      <label className="form-field"><span>Số điện thoại</span><input inputMode="tel" value={addressDraft.recipientPhone} onChange={(event) => setAddressDraft({ ...addressDraft, recipientPhone: event.target.value })} /></label>
                      <label className="form-field"><span>Địa chỉ cụ thể</span><input value={addressDraft.addressLine} onChange={(event) => setAddressDraft({ ...addressDraft, addressLine: event.target.value })} /></label>
                      <label className="form-field"><span>Phường/Xã</span><input value={addressDraft.ward} onChange={(event) => setAddressDraft({ ...addressDraft, ward: event.target.value })} placeholder="Ví dụ: Thạnh Xuân" /></label>
                      <label className="form-field"><span>Quận/Huyện</span><input value={addressDraft.district} onChange={(event) => setAddressDraft({ ...addressDraft, district: event.target.value })} /></label>
                      <label className="form-field"><span>Tỉnh/Thành phố</span><input value={addressDraft.city} onChange={(event) => setAddressDraft({ ...addressDraft, city: event.target.value })} /></label>
                      <label className="form-field"><span>Vĩ độ</span><input inputMode="decimal" value={addressDraft.latitude} onChange={(event) => setAddressDraft({ ...addressDraft, latitude: event.target.value })} /></label>
                      <label className="form-field"><span>Kinh độ</span><input inputMode="decimal" value={addressDraft.longitude} onChange={(event) => setAddressDraft({ ...addressDraft, longitude: event.target.value })} /></label>
                    </div>
                    <div className="checkout-address__actions">
                      <button className="button button--secondary" onClick={() => void useCurrentLocation()} type="button">Lấy GPS hiện tại</button>
                      <button className="button button--primary" disabled={savingAddress || !addressDraft.addressLine || !addressDraft.ward} onClick={() => void saveAddress()} type="button">
                        {savingAddress ? "Đang lưu..." : "Lưu địa chỉ"}
                      </button>
                    </div>
                  </details>
                  {shippingQuote && <p className="checkout-address__quote">Cách quán {shippingQuote.distanceKm} km · phí giao {formatVnd(shippingQuote.feeVnd)}</p>}
                  {shippingError && <p className="form-error" role="alert">{shippingError}</p>}
                </div>
              )}
            </section>

            <section className="checkout-panel">
              <span className="checkout-step">02</span>
              <div><h2>Thanh toán</h2><p>Chọn cách thanh toán phù hợp với bạn.</p></div>
              <div className="payment-options">
                <label className={`payment-choice${paymentMethod === "COD" ? " is-selected" : ""}`}>
                  <input type="radio" name="payment" value="COD" checked={paymentMethod === "COD"} onChange={() => setPaymentMethod("COD")} />
                  <span className="payment-choice__cash">₫</span><span><strong>Tiền mặt tại cửa hàng</strong><small>Thanh toán khi nhận món · COD</small></span><span className={`fulfillment-option__radio${paymentMethod === "COD" ? " is-checked" : ""}`} />
                </label>
                <label className={`payment-choice${paymentMethod === "ONLINE" ? " is-selected" : ""}`}>
                  <input type="radio" name="payment" value="ONLINE" checked={paymentMethod === "ONLINE"} onChange={() => setPaymentMethod("ONLINE")} />
                  <span className="payment-choice__cash">↗</span><span><strong>Thanh toán trực tuyến</strong><small>PayOS · VNPAY · MoMo sandbox</small></span><span className={`fulfillment-option__radio${paymentMethod === "ONLINE" ? " is-checked" : ""}`} />
                </label>
              </div>
              {paymentMethod === "ONLINE" && (
                <label className="form-field checkout-provider">
                  <span>Cổng thanh toán</span>
                  <select
                    value={paymentProvider}
                    onChange={(event) => {
                      const selectedProvider = paymentProviderOptions.find((option) => option.value === event.target.value);
                      if (selectedProvider) {
                        setPaymentProvider(selectedProvider.value);
                      }
                    }}
                  >
                    {paymentProviderOptions.map((option) => (
                      <option key={option.value} value={option.value}>{option.label}</option>
                    ))}
                  </select>
                </label>
              )}
              {paymentMethod === "ONLINE" && <div className="checkout-payment-note">Đơn chờ xác nhận tối đa 15 phút. Chỉ webhook có chữ ký hợp lệ mới xác nhận thanh toán.</div>}
            </section>

            <section className="checkout-panel">
              <span className="checkout-step">03</span>
              <div><h2>Ghi chú đơn hàng</h2><p>Điều gì giúp nhà Vua chuẩn bị tốt hơn?</p></div>
              <label className="form-field"><span>Lời nhắn cho cửa hàng <small>(không bắt buộc)</small></span><textarea value={customerNote} onChange={(event) => setCustomerNote(event.target.value)} maxLength={500} rows={3} placeholder="Ví dụ: mình sẽ đến lấy lúc 15:30..." /></label>
            </section>

            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button--primary checkout-submit" disabled={busy} type="submit">
              {busy ? "Đang gửi đơn..." : paymentMethod === "ONLINE" ? "Tiếp tục thanh toán" : "Xác nhận đặt món"} {!busy && <Icon name="arrow" size={18} />}
            </button>
            <p className="checkout-terms">Bằng việc xác nhận, bạn đồng ý với thông tin đơn hàng và cách nhận món đã chọn.</p>
          </form>

          <aside className="cart-summary checkout-summary">
            <span className="eyebrow">ĐƠN CỦA BẠN</span>
            <h2>{resolvedItems.length} lựa chọn ngon lành</h2>
            <div className="checkout-item-list">
              {resolvedItems.map(({ item, product }) => {
                const toppingTotal = item.toppingSlugs.reduce((sum, slug) => sum + (toppings.find((topping) => topping.slug === slug)?.priceVnd ?? 0), 0);
                return (
                  <div className="checkout-item" key={item.key}>
                    <span className="checkout-item__quantity">{item.quantity}</span>
                    <span className="checkout-item__name">{product.name}<small>{item.size ? `Size ${item.size}` : "Combo"} · {item.sugarPercent}% đường · {item.iceLevel}{item.toppingSlugs.length ? ` · ${item.toppingSlugs.length} topping` : ""}</small></span>
                    <strong>{formatVnd((priceFor(product, item.size ?? "M") + toppingTotal) * item.quantity)}</strong>
                  </div>
                );
              })}
            </div>
            <div className="cart-summary__row"><span>Tạm tính</span><strong>{formatVnd(subtotalVnd)}</strong></div>
            <div className="cart-summary__row"><span>Phí giao hàng</span><strong>{formatVnd(fulfillmentType === "DELIVERY" ? shippingQuote?.feeVnd ?? 0 : 0)}</strong></div>
            <div className="cart-summary__total"><span>Tổng thanh toán</span><strong>{formatVnd(subtotalVnd + (fulfillmentType === "DELIVERY" ? shippingQuote?.feeVnd ?? 0 : 0))}</strong></div>
            <Link className="cart-summary__help" href="/cart">Quay lại chỉnh giỏ hàng</Link>
          </aside>
        </div>
      </section>
    </>
  );
}
