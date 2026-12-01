"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/components/auth-context";
import { Icon } from "@/components/icon";
import { apiRequest } from "@/lib/api-client";
import { formatVnd } from "@/lib/catalog";

type OrderSummary = {
  id: string;
  code: string;
  status: string;
  totalVnd: number;
  fulfillmentType: string;
  paymentMethod: string;
  createdAt: string;
  payments: { provider: "PAYOS" | "VNPAY" | "MOMO"; status: string }[];
  items: { id: string; productName: string; quantity: number; sizeCode: string | null }[];
};

const orderStatuses: Record<string, string> = {
  PENDING_PAYMENT: "Chờ thanh toán",
  CONFIRMED: "Đã xác nhận",
  PREPARING: "Đang pha chế",
  READY_FOR_PICKUP: "Sẵn sàng",
  SHIPPER_ASSIGNED: "Đã gán shipper",
  PICKED_UP: "Đã lấy hàng",
  IN_DELIVERY: "Đang giao",
  COMPLETED: "Hoàn thành",
  CANCELLED: "Đã hủy",
  DELIVERY_FAILED: "Giao thất bại",
  REFUNDED: "Đã hoàn tiền",
};
const membershipTiers: Record<string, string> = {
  knight: "Hiệp Sĩ",
  noble: "Quý Tộc",
  prince: "Hoàng Tử",
  king: "Vua",
};

export default function AccountPage() {
  const router = useRouter();
  const { user, loading, logout } = useAuth();
  const [orders, setOrders] = useState<OrderSummary[]>([]);
  const [ordersLoading, setOrdersLoading] = useState(false);
  const [error, setError] = useState("");
  const [payingOrder, setPayingOrder] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    setOrdersLoading(true);
    void apiRequest<{ items: OrderSummary[] }>("/orders")
      .then((result) => setOrders(result.items))
      .catch((requestError: unknown) => setError(requestError instanceof Error ? requestError.message : "Không thể tải lịch sử đơn."))
      .finally(() => setOrdersLoading(false));
  }, [user]);

  async function signOut() {
    await logout();
    router.replace("/");
  }

  async function continuePayment(order: OrderSummary) {
    setPayingOrder(order.code);
    setError("");
    try {
      const result = await apiRequest<{ payment: { checkoutUrl: string } }>(
        `/payments/orders/${encodeURIComponent(order.code)}/intent`,
        {
          method: "POST",
          body: { provider: order.payments[0]?.provider ?? "PAYOS" },
        },
      );
      window.location.assign(result.payment.checkoutUrl);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Không thể tiếp tục thanh toán.");
      setPayingOrder(null);
    }
  }

  if (loading) {
    return <section className="account-placeholder"><div className="auth-simple-card">Đang kiểm tra phiên đăng nhập...</div></section>;
  }

  if (!user) {
    return (
      <section className="account-placeholder">
        <div className="account-placeholder__card">
          <span className="account-placeholder__crown">♛</span>
          <span className="eyebrow">GÓC RIÊNG CỦA THẦN DÂN</span>
          <h1>Chào mừng bạn<br /><em>đến nhà Vua</em></h1>
          <p>Đăng nhập để theo dõi đơn hàng, lưu thông tin và trở thành thành viên thân thiết.</p>
          <div className="account-guest-actions"><Link className="button button--primary" href="/login">Đăng nhập <Icon name="arrow" size={18} /></Link><Link href="/register">Tạo tài khoản mới</Link></div>
        </div>
      </section>
    );
  }

  return (
    <>
      <section className="page-hero page-hero--compact">
        <div className="container page-hero__inner">
          <div><span className="eyebrow">GÓC THẦN DÂN</span><h1>Xin chào, <em>{user.fullName}</em></h1><p>Quản lý thông tin và xem những ly ngon bạn đã đặt.</p></div>
          <div className="page-hero__seal" aria-hidden="true">♛</div>
        </div>
      </section>
      <section className="section account-page">
        <div className="container account-layout">
          <aside className="account-profile">
            <span className="account-profile__avatar">{user.fullName.trim().charAt(0).toUpperCase()}</span>
            <span className="eyebrow">THÀNH VIÊN {membershipTiers[user.membershipTier] ?? user.membershipTier}</span>
            <h2>{user.fullName}</h2>
            <p>{user.email}</p>
            <p>{user.phone ?? "Chưa thêm số điện thoại"}</p>
            <span className={`account-verification${user.emailVerified ? " is-verified" : ""}`}>{user.emailVerified ? "✓ Email đã xác minh" : "Email chưa xác minh"}</span>
            {!user.emailVerified && <Link className="account-profile__verify" href={`/verify-email?email=${encodeURIComponent(user.email)}`}>Xác minh ngay</Link>}
            <button className="account-signout" type="button" onClick={() => void signOut()}>Đăng xuất</button>
          </aside>
          <div className="account-orders">
            <div className="account-orders__heading"><div><span className="eyebrow">HÀNH TRÌNH VỊ NGON</span><h2>Đơn hàng của tôi</h2></div><Link className="text-link" href="/menu">Đặt món <Icon name="arrow" size={17} /></Link></div>
            {error && <p className="form-error" role="alert">{error}</p>}
            {ordersLoading ? (
              <div className="account-order-empty">Đang tải đơn hàng...</div>
            ) : orders.length === 0 ? (
              <div className="account-order-empty"><span>🧋</span><strong>Chưa có đơn hàng nào</strong><p>Ly ngon đầu tiên đang chờ bạn chọn.</p><Link className="button button--primary" href="/menu">Mở thực đơn</Link></div>
            ) : (
              <div className="account-order-list">
                {orders.map((order) => (
                  <article className="account-order" key={order.id}>
                    <div className="account-order__top">
                      {order.fulfillmentType === "DELIVERY" ? <Link href={`/account/orders/${order.code}`}>{order.code}</Link> : <strong>{order.code}</strong>}
                      <span className={`order-status order-status--${order.status.toLowerCase()}`}>{orderStatuses[order.status] ?? order.status}</span>
                    </div>
                    <p>{new Date(order.createdAt).toLocaleString("vi-VN", { dateStyle: "medium", timeStyle: "short" })}</p>
                    <div className="account-order__items">{order.items.map((item) => <span key={item.id}>{item.quantity} × {item.productName}{item.sizeCode ? ` · Size ${item.sizeCode}` : ""}</span>)}</div>
                    <div className="account-order__total"><span>{order.fulfillmentType === "PICKUP" ? "Đến lấy" : "Giao hàng"}</span><strong>{formatVnd(order.totalVnd)}</strong></div>
                    {order.paymentMethod === "ONLINE" && order.status === "PENDING_PAYMENT" && (
                      <button
                        className="account-order__pay"
                        type="button"
                        disabled={payingOrder === order.code}
                        onClick={() => void continuePayment(order)}
                      >
                        {payingOrder === order.code ? "Đang kết nối..." : "Tiếp tục thanh toán"}
                        <Icon name="arrow" size={16} />
                      </button>
                    )}
                  </article>
                ))}
              </div>
            )}
            {(user.role === "admin" || user.role === "staff") && (
              <div className="account-admin-note">
                <strong>Khu vực vận hành</strong>
                <p>Mở bảng điều phối để theo dõi đơn hàng, bếp và giao nhận.</p>
                <Link className="button button--primary" href="/admin">Mở Admin <Icon name="arrow" size={17} /></Link>
              </div>
            )}
          </div>
        </div>
      </section>
    </>
  );
}
