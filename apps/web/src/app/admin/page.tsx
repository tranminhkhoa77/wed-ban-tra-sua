"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAuth } from "@/components/auth-context";
import { Icon } from "@/components/icon";
import { apiRequest } from "@/lib/api-client";
import { formatVnd } from "@/lib/catalog";

type AdminTab = "overview" | "orders" | "kds" | "catalog" | "deliveries" | "shippers" | "cod" | "refunds";
type Dashboard = {
  todayOrders: number;
  todayRevenueVnd: number;
  openOrders: number;
  cancelledOrders: number;
  pendingPayments: number;
  pendingApplications: number;
  salesByDay: { date: string; orders: number; revenueVnd: number }[];
  popularItems: { productName: string; quantity: number }[];
};
type AdminCatalog = {
  categories: { id: string; name: string; slug: string }[];
  products: {
    id: string;
    name: string;
    slug: string;
    isAvailable: boolean;
    category: { name: string };
    sizes: { id: string; code: string; priceVnd: number }[];
    fixedPriceVnd: number | null;
  }[];
  toppings: { id: string; name: string; priceVnd: number; isActive: boolean }[];
};
type AdminOrder = {
  id: string;
  code: string;
  status: string;
  fulfillmentType: "PICKUP" | "DELIVERY";
  paymentMethod: "COD" | "ONLINE";
  totalVnd: number;
  createdAt: string;
  addressSnapshot: unknown;
  customerNote: string;
  user: { fullName: string; phone: string | null; email: string };
  items: {
    id: string;
    productName: string;
    quantity: number;
    sizeCode: string | null;
    sugarPercent: number;
    iceLevel: string;
    note: string;
    toppings: { nameSnapshot: string }[];
  }[];
  payments: {
    id: string;
    provider: string;
    amountVnd: number;
    status: string;
    refunds: { amountVnd: number; status: string }[];
  }[];
  delivery: null | {
    id: string;
    status: string;
    shipperProfileId: string | null;
    codAmountDueVnd: number;
    codCollectedVnd: number | null;
    shipperProfile: null | { contactPhone: string; user: { fullName: string } };
  };
};
type KitchenOrder = Pick<AdminOrder, "id" | "code" | "status" | "fulfillmentType" | "createdAt" | "user" | "items" | "customerNote">;
type OnlineShipper = {
  id: string;
  contactPhone: string;
  vehiclePlate: string;
  user: { fullName: string };
  locations: { latitude: number; longitude: number; createdAt: string }[];
};
type ShipperApplication = {
  id: string;
  user: { fullName: string; email: string; phone: string | null };
  contactPhone: string;
  governmentId: string;
  driverLicense: string;
  vehicleType: string;
  vehiclePlate: string;
  portraitUrl: string | null;
  idFrontUrl: string | null;
  idBackUrl: string | null;
  driverLicenseUrl: string | null;
  bankName: string;
  bankAccountName: string;
  bankAccount: string;
  createdAt: string;
};
type CodBalance = {
  shipperProfileId: string;
  fullName: string;
  phone: string;
  vehiclePlate: string;
  codHeldVnd: number;
};
type CodSettlement = {
  id: string;
  amountVnd: number;
  note: string | null;
  createdAt: string;
  shipperProfile: { user: { fullName: string }; vehiclePlate: string };
};
type Refund = {
  id: string;
  amountVnd: number;
  reason: string;
  status: string;
  providerRef: string | null;
  createdAt: string;
  payment: {
    id: string;
    provider: string;
    amountVnd: number;
    status: string;
    order: { code: string; totalVnd: number; user: { fullName: string } };
  };
};
type Delivery = {
  id: string;
  status: string;
  codAmountDueVnd: number;
  order: {
    code: string;
    status: string;
    totalVnd: number;
    paymentMethod: string;
    addressSnapshot: unknown;
    user: { fullName: string; phone: string | null };
    items: { productName: string; quantity: number }[];
  };
  shipperProfile: null | {
    id: string;
    contactPhone: string;
    vehiclePlate: string;
    user: { fullName: string };
    locations: { latitude: number; longitude: number; createdAt: string }[];
  };
};

const orderLabels: Record<string, string> = {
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
const tabs: { id: AdminTab; label: string; icon: "home" | "bag" | "menu" | "pin" | "user" | "arrow" }[] = [
  { id: "overview", label: "Tổng quan", icon: "home" },
  { id: "orders", label: "Đơn hàng", icon: "bag" },
  { id: "kds", label: "Bếp / pha chế", icon: "menu" },
  { id: "catalog", label: "Thực đơn", icon: "menu" },
  { id: "deliveries", label: "Điều phối", icon: "pin" },
  { id: "shippers", label: "Shipper", icon: "user" },
  { id: "cod", label: "Đối soát COD", icon: "bag" },
  { id: "refunds", label: "Hoàn tiền", icon: "arrow" },
];

function useAdminApi() {
  const [dashboard, setDashboard] = useState<Dashboard | null>(null);
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [kitchenOrders, setKitchenOrders] = useState<KitchenOrder[]>([]);
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [onlineShippers, setOnlineShippers] = useState<OnlineShipper[]>([]);
  const [applications, setApplications] = useState<ShipperApplication[]>([]);
  const [codBalances, setCodBalances] = useState<CodBalance[]>([]);
  const [pendingSettlements, setPendingSettlements] = useState<CodSettlement[]>([]);
  const [refunds, setRefunds] = useState<Refund[]>([]);
  const [catalog, setCatalog] = useState<AdminCatalog | null>(null);
  const [error, setError] = useState("");
  const [loadingData, setLoadingData] = useState(true);

  const load = useCallback(async (includeAdminData: boolean) => {
    setLoadingData(true);
    setError("");
    try {
      const [dashboardResult, ordersResult, kitchenResult, catalogResult, deliveryResult, shipperResult, applicationResult, codResult, refundResult] =
        await Promise.all([
          apiRequest<Dashboard>("/admin/dashboard"),
          apiRequest<{ items: AdminOrder[] }>("/admin/orders?limit=100"),
          apiRequest<{ items: KitchenOrder[] }>("/admin/kds"),
          apiRequest<AdminCatalog>("/admin/catalog"),
          apiRequest<{ items: Delivery[] }>("/admin/deliveries"),
          apiRequest<{ items: OnlineShipper[] }>("/admin/shippers/online"),
          includeAdminData
            ? apiRequest<{ items: ShipperApplication[] }>("/admin/shipper-applications/applications")
            : Promise.resolve({ items: [] as ShipperApplication[] }),
          apiRequest<{ balances: CodBalance[]; pendingSettlements: CodSettlement[] }>("/admin/cod/settlements"),
          includeAdminData
            ? apiRequest<{ items: Refund[] }>("/admin/refunds")
            : Promise.resolve({ items: [] as Refund[] }),
        ]);
      setDashboard(dashboardResult);
      setOrders(ordersResult.items);
      setKitchenOrders(kitchenResult.items);
      setCatalog(catalogResult);
      setDeliveries(deliveryResult.items);
      setOnlineShippers(shipperResult.items);
      setApplications(applicationResult.items);
      setCodBalances(codResult.balances);
      setPendingSettlements(codResult.pendingSettlements);
      setRefunds(refundResult.items);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Không tải được dữ liệu vận hành.");
    } finally {
      setLoadingData(false);
    }
  }, []);

  return {
    dashboard, orders, kitchenOrders, catalog, deliveries, onlineShippers, applications,
    codBalances, pendingSettlements, refunds, error, loadingData, load, setError,
  };
}

export default function AdminPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const {
    dashboard, orders, kitchenOrders, catalog, deliveries, onlineShippers, applications,
    codBalances, pendingSettlements, refunds, error, loadingData, load, setError,
  } = useAdminApi();
  const [tab, setTab] = useState<AdminTab>("overview");
  const [busy, setBusy] = useState(false);
  const [settlementAmounts, setSettlementAmounts] = useState<Record<string, string>>({});
  const isAdmin = user?.role === "admin";

  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/admin");
    if (user && user.role !== "admin" && user.role !== "staff") router.replace("/account");
  }, [loading, user, router]);

  useEffect(() => {
    if (user && (user.role === "admin" || user.role === "staff")) void load(user.role === "admin");
  }, [user, load]);

  const currentDay = useMemo(() => new Date().toLocaleDateString("sv-SE", { timeZone: "Asia/Ho_Chi_Minh" }), []);

  async function refresh() {
    if (user) await load(user.role === "admin");
  }

  async function runAction(action: () => Promise<unknown>, successMessage: string) {
    setBusy(true);
    setError("");
    try {
      await action();
      await refresh();
      setError(successMessage);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Thao tác không thành công.");
    } finally {
      setBusy(false);
    }
  }

  async function changeOrderStatus(order: AdminOrder | KitchenOrder, status: string) {
    const reason = status === "CANCELLED" ? window.prompt("Lý do hủy đơn:")?.trim() : undefined;
    if (status === "CANCELLED" && !reason) return;
    await runAction(
      () => apiRequest(`/admin/orders/${order.id}/status`, { method: "PATCH", body: { status, reason } }),
      `Đã cập nhật đơn ${order.code}.`,
    );
  }

  async function reviewApplication(profileId: string, decision: "APPROVED" | "REJECTED") {
    const reason = decision === "REJECTED" ? window.prompt("Lý do từ chối hồ sơ:")?.trim() : undefined;
    if (decision === "REJECTED" && !reason) return;
    await runAction(
      () => apiRequest(`/admin/shipper-applications/applications/${profileId}`, {
        method: "PATCH",
        body: { decision, reason },
      }),
      decision === "APPROVED" ? "Đã duyệt hồ sơ shipper." : "Đã từ chối hồ sơ shipper.",
    );
  }

  async function setProductAvailability(productId: string, isAvailable: boolean) {
    await runAction(
      () => apiRequest(`/admin/products/${productId}/availability`, {
        method: "PATCH",
        body: { isAvailable },
      }),
      isAvailable ? "Đã mở bán món." : "Đã ẩn món khỏi thực đơn.",
    );
  }

  async function setToppingAvailability(toppingId: string, isActive: boolean) {
    await runAction(
      () => apiRequest(`/admin/toppings/${toppingId}/availability`, {
        method: "PATCH",
        body: { isActive },
      }),
      isActive ? "Đã mở bán topping." : "Đã ẩn topping.",
    );
  }

  async function assignShipper(delivery: Delivery, shipperProfileId: string) {
    if (!shipperProfileId) return;
    await runAction(
      () => apiRequest(`/admin/deliveries/${delivery.id}/assign`, {
        method: "POST",
        body: { shipperProfileId },
      }),
      `Đã gửi offer 30 giây cho đơn ${delivery.order.code}.`,
    );
  }

  async function createSettlement(shipperProfileId: string) {
    const amountVnd = Number(settlementAmounts[shipperProfileId]);
    if (!Number.isSafeInteger(amountVnd) || amountVnd < 1) {
      setError("Nhập số tiền COD hợp lệ.");
      return;
    }
    await runAction(
      () => apiRequest("/admin/cod/settlements", {
        method: "POST",
        body: { shipperProfileId, amountVnd },
      }),
      "Đã tạo phiếu nộp COD, chờ Admin xác nhận.",
    );
    setSettlementAmounts((previous) => ({ ...previous, [shipperProfileId]: "" }));
  }

  async function startRefund(order: AdminOrder, paymentId: string, amountVnd: number) {
    const reason = window.prompt(`Lý do hoàn tiền cho đơn ${order.code}:`)?.trim();
    if (!reason) return;
    await runAction(
      () => apiRequest(`/admin/payments/${paymentId}/refunds`, {
        method: "POST",
        body: { amountVnd, reason },
      }),
      "Đã tạo phiếu hoàn. Thực hiện hoàn tại cổng thanh toán trước khi xác nhận kết quả.",
    );
  }

  async function resolveRefund(refund: Refund, status: "SUCCEEDED" | "FAILED") {
    const providerRef = status === "SUCCEEDED"
      ? window.prompt("Nhập mã giao dịch hoàn tiền từ cổng thanh toán:")?.trim()
      : undefined;
    if (status === "SUCCEEDED" && !providerRef) return;
    await runAction(
      () => apiRequest(`/admin/refunds/${refund.id}`, {
        method: "PATCH",
        body: { status, providerRef },
      }),
      status === "SUCCEEDED" ? "Đã ghi nhận giao dịch hoàn tiền." : "Đã ghi nhận phiếu hoàn thất bại.",
    );
  }

  function exportReport() {
    if (!dashboard) return;
    const rows = [
      ["Ngày", "Số đơn", "Doanh thu (VND)"],
      ...dashboard.salesByDay.map((day) => [day.date, String(day.orders), String(day.revenueVnd)]),
      [],
      ["Món bán chạy", "Số lượng"],
      ...dashboard.popularItems.map((item) => [item.productName, String(item.quantity)]),
    ];
    const csv = rows.map((row) => row.map((cell) => `"${String(cell ?? "").replaceAll('"', '""')}"`).join(",")).join("\r\n");
    const url = URL.createObjectURL(new Blob(["\uFEFF", csv], { type: "text/csv;charset=utf-8" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `minh-khoa-bao-cao-${currentDay}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (loading || !user || (user.role !== "admin" && user.role !== "staff")) {
    return <section className="admin-placeholder"><div className="admin-card">{loading ? "Đang kiểm tra quyền truy cập..." : "Đang chuyển trang..."}</div></section>;
  }

  const todaySales = dashboard?.salesByDay.find((day) => day.date === currentDay);
  const maxSales = Math.max(1, ...(dashboard?.salesByDay.map((day) => day.revenueVnd) ?? [0]));

  return (
    <section className="admin-shell">
      <header className="admin-topbar">
        <Link href="/" className="admin-brand"><span className="admin-brand__seal">♛</span><span><strong>MINH KHOA</strong><small>TRUNG TÂM VẬN HÀNH</small></span></Link>
        <div className="admin-topbar__actions">
          <span>{user.fullName} · {isAdmin ? "Quản trị viên" : "Nhân viên"}</span>
          <button className="admin-button admin-button--quiet" type="button" onClick={() => void refresh()} disabled={loadingData}><Icon name="refresh" size={16} /> Làm mới</button>
          <Link className="admin-button admin-button--quiet" href="/account">Tài khoản</Link>
        </div>
      </header>

      <div className="admin-workspace">
        <aside className="admin-sidebar">
          <span className="eyebrow">ĐIỀU HÀNH NHÀ VUA</span>
          <nav aria-label="Điều hướng quản trị">
            {tabs.filter((item) => item.id !== "refunds" || isAdmin).map((item) => (
              <button key={item.id} className={tab === item.id ? "admin-nav-item is-active" : "admin-nav-item"} type="button" onClick={() => setTab(item.id)}>
                <Icon name={item.icon} size={18} /> {item.label}
                {item.id === "orders" && dashboard && dashboard.openOrders > 0 && <span>{dashboard.openOrders}</span>}
                {item.id === "shippers" && dashboard && dashboard.pendingApplications > 0 && <span>{dashboard.pendingApplications}</span>}
              </button>
            ))}
          </nav>
          <div className="admin-sidebar__footer"><span className="admin-online-dot" /> Hệ thống đang kết nối</div>
        </aside>

        <main className="admin-content">
          <div className="admin-page-heading">
            <div><span className="eyebrow">MINH KHOA · QUẬN 12</span><h1>{tabs.find((item) => item.id === tab)?.label}</h1><p>Quản lý đơn hàng, pha chế và giao nhận tại một nơi.</p></div>
            {tab === "overview" && <button className="admin-button admin-button--gold" type="button" onClick={exportReport}>Xuất báo cáo CSV</button>}
          </div>
          {error && <div className={error.startsWith("Đã ") ? "admin-alert admin-alert--success" : "admin-alert"} role="status">{error}</div>}
          {loadingData && <div className="admin-card admin-loading">Đang đồng bộ dữ liệu vận hành...</div>}

          {!loadingData && tab === "overview" && dashboard && (
            <>
              <div className="admin-kpis">
                <article className="admin-kpi"><span>Doanh thu hôm nay</span><strong>{formatVnd(dashboard.todayRevenueVnd)}</strong><small>{todaySales?.orders ?? 0} đơn trong ngày</small></article>
                <article className="admin-kpi"><span>Đơn cần xử lý</span><strong>{dashboard.openOrders}</strong><small>{dashboard.pendingPayments} đơn chờ thanh toán</small></article>
                <article className="admin-kpi"><span>Đơn mới hôm nay</span><strong>{dashboard.todayOrders}</strong><small>{dashboard.cancelledOrders} đơn đã hủy</small></article>
                <article className="admin-kpi"><span>Hồ sơ shipper chờ duyệt</span><strong>{dashboard.pendingApplications}</strong><small>Chỉ Admin xem và duyệt hồ sơ</small></article>
              </div>
              <div className="admin-overview-grid">
                <section className="admin-card admin-chart">
                  <div className="admin-card-heading"><div><span className="eyebrow">7 NGÀY GẦN NHẤT</span><h2>Doanh thu hoàn thành</h2></div></div>
                  <div className="admin-bars" aria-label="Biểu đồ doanh thu 7 ngày">
                    {dashboard.salesByDay.map((day) => (
                      <div className="admin-bar-column" key={day.date} title={`${day.date}: ${formatVnd(day.revenueVnd)}`}>
                        <div className="admin-bar-track"><span style={{ height: `${Math.max(3, (day.revenueVnd / maxSales) * 100)}%` }} /></div>
                        <small>{day.date.slice(5)}</small>
                      </div>
                    ))}
                  </div>
                </section>
                <section className="admin-card">
                  <div className="admin-card-heading"><div><span className="eyebrow">BEST SELLERS</span><h2>Món bán chạy</h2></div></div>
                  {dashboard.popularItems.length ? dashboard.popularItems.map((item, index) => (
                    <div className="admin-popular-row" key={item.productName}><span>{String(index + 1).padStart(2, "0")}</span><strong>{item.productName}</strong><b>{item.quantity} ly</b></div>
                  )) : <p className="admin-empty">Chưa có đơn hoàn thành trong tuần.</p>}
                </section>
              </div>
              <div className="admin-card admin-recent">
                <div className="admin-card-heading"><div><span className="eyebrow">CẦN QUAN TÂM</span><h2>Đơn hàng mới nhất</h2></div><button className="admin-text-button" type="button" onClick={() => setTab("orders")}>Xem tất cả <Icon name="arrow" size={15} /></button></div>
                <OrderTable orders={orders.slice(0, 6)} onStatus={changeOrderStatus} onRefund={isAdmin ? startRefund : undefined} busy={busy} />
              </div>
            </>
          )}

          {!loadingData && tab === "catalog" && catalog && (
            <section className="admin-card">
              <div className="admin-card-heading"><div><span className="eyebrow">DANH MỤC & MÓN</span><h2>{catalog.products.length} món · {catalog.toppings.length} topping</h2></div></div>
              <p className="admin-finance-note">Tại đây có thể ẩn món hoặc topping hết hàng để không nhận thêm đơn. Giá và nội dung món vẫn theo catalog đã seed.</p>
              <div className="admin-catalog-list">
                {catalog.categories.map((category) => {
                  const products = catalog.products.filter((product) => product.category.name === category.name);
                  if (!products.length) return null;
                  return <section className="admin-catalog-category" key={category.id}>
                    <h3>{category.name}</h3>
                    {products.map((product) => <div className="admin-catalog-row" key={product.id}>
                      <div><strong>{product.name}</strong><span>{product.sizes.length ? product.sizes.map((size) => `${size.code} ${formatVnd(size.priceVnd)}`).join(" · ") : formatVnd(product.fixedPriceVnd ?? 0)}</span></div>
                      <span className={`admin-status ${product.isAvailable ? "admin-status--completed" : "admin-status--cancelled"}`}>{product.isAvailable ? "Đang bán" : "Tạm hết"}</span>
                      <button className="admin-button admin-button--quiet" type="button" disabled={busy} onClick={() => void setProductAvailability(product.id, !product.isAvailable)}>{product.isAvailable ? "Ẩn món" : "Mở bán"}</button>
                    </div>)}
                  </section>;
                })}
              </div>
              <div className="admin-card-heading admin-card-heading--sub"><div><span className="eyebrow">TOPPING</span><h2>Trạng thái bán topping</h2></div></div>
              <div className="admin-catalog-list">
                {catalog.toppings.map((topping) => <div className="admin-catalog-row" key={topping.id}>
                  <div><strong>{topping.name}</strong><span>{formatVnd(topping.priceVnd)}</span></div>
                  <span className={`admin-status ${topping.isActive ? "admin-status--completed" : "admin-status--cancelled"}`}>{topping.isActive ? "Đang bán" : "Tạm hết"}</span>
                  <button className="admin-button admin-button--quiet" type="button" disabled={busy} onClick={() => void setToppingAvailability(topping.id, !topping.isActive)}>{topping.isActive ? "Ẩn topping" : "Mở bán"}</button>
                </div>)}
              </div>
            </section>
          )}

          {!loadingData && tab === "orders" && (
            <section className="admin-card">
              <div className="admin-card-heading"><div><span className="eyebrow">ĐƠN HÀNG</span><h2>{orders.length} đơn gần nhất</h2></div></div>
              <OrderTable orders={orders} onStatus={changeOrderStatus} onRefund={isAdmin ? startRefund : undefined} busy={busy} />
            </section>
          )}

          {!loadingData && tab === "kds" && (
            <div className="admin-kds-grid">
              {(["CONFIRMED", "PREPARING", "READY_FOR_PICKUP"] as const).map((status) => {
                const stageOrders = kitchenOrders.filter((order) => order.status === status);
                return (
                  <section className="admin-kds-column" key={status}>
                    <header><span>{orderLabels[status]}</span><b>{stageOrders.length}</b></header>
                    {stageOrders.map((order) => (
                      <article className="admin-kds-ticket" key={order.id}>
                        <div className="admin-kds-ticket__top"><strong>{order.code}</strong><small>{new Date(order.createdAt).toLocaleTimeString("vi-VN", { hour: "2-digit", minute: "2-digit" })}</small></div>
                        <p>{order.user.fullName} · {order.fulfillmentType === "PICKUP" ? "Đến lấy" : "Giao hàng"}</p>
                        {order.items.map((item) => (
                          <div className="admin-kds-item" key={item.id}>
                            <strong>{item.quantity} × {item.productName}{item.sizeCode ? ` · ${item.sizeCode}` : ""}</strong>
                            <small>{item.sugarPercent}% đường · đá {item.iceLevel}{item.toppings.length ? ` · ${item.toppings.map((topping) => topping.nameSnapshot).join(", ")}` : ""}</small>
                            {item.note && <small className="admin-kds-note">Ghi chú: {item.note}</small>}
                          </div>
                        ))}
                        {order.customerNote && <p className="admin-kds-note">Lời nhắn: {order.customerNote}</p>}
                        {status === "CONFIRMED" && <button className="admin-button admin-button--gold" type="button" disabled={busy} onClick={() => void changeOrderStatus(order, "PREPARING")}>Bắt đầu pha</button>}
                        {status === "PREPARING" && <button className="admin-button admin-button--gold" type="button" disabled={busy} onClick={() => void changeOrderStatus(order, "READY_FOR_PICKUP")}>Hoàn thành món</button>}
                        {status === "READY_FOR_PICKUP" && order.fulfillmentType === "PICKUP" && <button className="admin-button admin-button--green" type="button" disabled={busy} onClick={() => void changeOrderStatus(order, "COMPLETED")}>Đã giao khách</button>}
                        {status === "READY_FOR_PICKUP" && order.fulfillmentType === "DELIVERY" && <button className="admin-button admin-button--quiet" type="button" onClick={() => setTab("deliveries")}>Chờ shipper nhận</button>}
                      </article>
                    ))}
                    {!stageOrders.length && <p className="admin-empty">Chưa có đơn ở công đoạn này.</p>}
                  </section>
                );
              })}
            </div>
          )}

          {!loadingData && tab === "deliveries" && (
            <section className="admin-card">
              <div className="admin-card-heading"><div><span className="eyebrow">ĐIỀU PHỐI</span><h2>{deliveries.length} đơn giao đang mở</h2></div><button className="admin-button admin-button--gold" type="button" disabled={busy} onClick={() => void runAction(() => apiRequest("/admin/dispatch/run", { method: "POST", body: {} }), "Đã chạy chu kỳ tự động phân công.")}>Phân công tự động</button></div>
              <div className="admin-delivery-list">
                {deliveries.map((delivery) => {
                  const address = delivery.order.addressSnapshot && typeof delivery.order.addressSnapshot === "object"
                    ? delivery.order.addressSnapshot as { addressLine?: string; ward?: string; district?: string; latitude?: number; longitude?: number }
                    : {};
                  return (
                    <article className="admin-delivery-row" key={delivery.id}>
                      <div className="admin-delivery-row__main">
                        <strong>{delivery.order.code}</strong><span className={`admin-status admin-status--${delivery.status.toLowerCase()}`}>{delivery.status}</span>
                        <p>{delivery.order.user.fullName} · {delivery.order.user.phone ?? "Chưa có số điện thoại"}</p>
                        <small>{address.addressLine}, {address.ward}, {address.district}</small>
                        <small>{delivery.order.items.map((item) => `${item.quantity}× ${item.productName}`).join(" · ")}</small>
                      </div>
                      <div className="admin-delivery-row__shipper">
                        {delivery.shipperProfile ? (
                          <><strong>{delivery.shipperProfile.user.fullName}</strong><span>{delivery.shipperProfile.vehiclePlate} · {delivery.shipperProfile.contactPhone}</span>
                            {delivery.shipperProfile.locations[0] && <a href={`https://www.google.com/maps?q=${delivery.shipperProfile.locations[0].latitude},${delivery.shipperProfile.locations[0].longitude}`} target="_blank" rel="noreferrer">Mở vị trí mới nhất <Icon name="arrow" size={14} /></a>}
                          </>
                        ) : (
                          <><label htmlFor={`shipper-${delivery.id}`}>Gán shipper online</label><select id={`shipper-${delivery.id}`} defaultValue=""><option value="">Chọn shipper</option>{onlineShippers.map((shipper) => <option key={shipper.id} value={shipper.id}>{shipper.user.fullName} · {shipper.vehiclePlate}</option>)}</select><button className="admin-button admin-button--gold" type="button" disabled={busy || delivery.status !== "UNASSIGNED" || delivery.order.status !== "READY_FOR_PICKUP"} onClick={(event) => { const select = event.currentTarget.parentElement?.querySelector("select"); if (select instanceof HTMLSelectElement) void assignShipper(delivery, select.value); }}>Gửi offer 30 giây</button></>
                        )}
                        {delivery.order.paymentMethod === "COD" && <b>COD cần thu: {formatVnd(delivery.codAmountDueVnd)}</b>}
                      </div>
                    </article>
                  );
                })}
                {!deliveries.length && <p className="admin-empty">Chưa có đơn giao đang mở.</p>}
              </div>
            </section>
          )}

          {!loadingData && tab === "shippers" && (
            <section className="admin-card">
              <div className="admin-card-heading"><div><span className="eyebrow">HỒ SƠ TÀI XẾ</span><h2>{applications.length} hồ sơ chờ duyệt</h2></div></div>
              {!isAdmin && <div className="admin-alert">Chỉ Admin được xem thông tin định danh và duyệt hồ sơ.</div>}
              <div className="admin-application-list">
                {applications.map((application) => (
                  <article className="admin-application" key={application.id}>
                    <div className="admin-application__heading"><div><strong>{application.user.fullName}</strong><span>{application.contactPhone} · {application.vehicleType} · {application.vehiclePlate}</span></div><small>{new Date(application.createdAt).toLocaleDateString("vi-VN")}</small></div>
                    <details>
                      <summary>Xem hồ sơ nhạy cảm (chỉ Admin)</summary>
                      <div className="admin-sensitive-grid">
                        <span>CCCD/CMND: ••••••••{application.governmentId.slice(-4)}</span>
                        <span>GPLX: {application.driverLicense}</span>
                        <span>Ngân hàng: {application.bankName}</span>
                        <span>Chủ tài khoản: {application.bankAccountName}</span>
                        <span>Số tài khoản: ••••••••{application.bankAccount.slice(-4)}</span>
                        {[["Ảnh chân dung", application.portraitUrl], ["CCCD mặt trước", application.idFrontUrl], ["CCCD mặt sau", application.idBackUrl], ["Bằng lái", application.driverLicenseUrl]].map(([label, url]) => url ? <a href={url} key={label} target="_blank" rel="noreferrer">{label}</a> : null)}
                      </div>
                    </details>
                    {isAdmin && <div className="admin-inline-actions"><button className="admin-button admin-button--green" type="button" disabled={busy} onClick={() => void reviewApplication(application.id, "APPROVED")}>Duyệt hồ sơ</button><button className="admin-button admin-button--quiet" type="button" disabled={busy} onClick={() => void reviewApplication(application.id, "REJECTED")}>Từ chối</button></div>}
                  </article>
                ))}
                {!applications.length && <p className="admin-empty">Không có hồ sơ chờ duyệt.</p>}
              </div>
            </section>
          )}

          {!loadingData && tab === "cod" && (
            <section className="admin-card">
              <div className="admin-card-heading"><div><span className="eyebrow">TIỀN THU HỘ</span><h2>Đối soát COD shipper</h2></div></div>
              <div className="admin-cod-list">
                {codBalances.map((balance) => (
                  <article className="admin-cod-row" key={balance.shipperProfileId}>
                    <div><strong>{balance.fullName}</strong><span>{balance.vehiclePlate} · {balance.phone}</span><b>Đang giữ: {formatVnd(balance.codHeldVnd)}</b></div>
                    <div className="admin-cod-form"><label className="sr-only" htmlFor={`cod-${balance.shipperProfileId}`}>Số tiền COD nộp</label><input id={`cod-${balance.shipperProfileId}`} inputMode="numeric" placeholder="Số tiền nộp" value={settlementAmounts[balance.shipperProfileId] ?? ""} onChange={(event) => setSettlementAmounts((previous) => ({ ...previous, [balance.shipperProfileId]: event.target.value }))} /><button className="admin-button admin-button--gold" type="button" disabled={busy || balance.codHeldVnd <= 0} onClick={() => void createSettlement(balance.shipperProfileId)}>Ghi nhận nộp</button></div>
                  </article>
                ))}
                {!codBalances.length && <p className="admin-empty">Chưa phát sinh COD cần đối soát.</p>}
              </div>
              <div className="admin-card-heading admin-card-heading--sub"><div><span className="eyebrow">CHỜ ADMIN XÁC NHẬN</span><h2>{pendingSettlements.length} phiếu nộp</h2></div></div>
              {pendingSettlements.map((settlement) => (
                <div className="admin-settlement-row" key={settlement.id}><span><strong>{settlement.shipperProfile.user.fullName}</strong> · {settlement.shipperProfile.vehiclePlate}</span><b>{formatVnd(settlement.amountVnd)}</b>{isAdmin ? <button className="admin-button admin-button--green" disabled={busy} type="button" onClick={() => void runAction(() => apiRequest(`/admin/cod/settlements/${settlement.id}/confirm`, { method: "PATCH", body: {} }), "Đã xác nhận nhận tiền COD.")}>Xác nhận đã nhận</button> : <small>Chờ Admin xác nhận</small>}</div>
              ))}
            </section>
          )}

          {!loadingData && tab === "refunds" && isAdmin && (
            <section className="admin-card">
              <div className="admin-card-heading"><div><span className="eyebrow">PHIẾU HOÀN</span><h2>Theo dõi hoàn tiền</h2></div></div>
              <p className="admin-finance-note">Hệ thống chỉ ghi nhận phiếu. Thực hiện hoàn tiền tại cổng thanh toán trước, sau đó cập nhật mã giao dịch ở đây; không đánh dấu thành công chỉ dựa trên thao tác này.</p>
              <div className="admin-refund-list">
                {refunds.map((refund) => (
                  <article className="admin-refund-row" key={refund.id}>
                    <div><strong>{refund.payment.order.code} · {refund.payment.order.user.fullName}</strong><span>{refund.payment.provider} · {refund.reason}</span><small>{new Date(refund.createdAt).toLocaleString("vi-VN")}</small></div>
                    <b>{formatVnd(refund.amountVnd)}</b>
                    <span className={`admin-status admin-status--${refund.status.toLowerCase()}`}>{refund.status}</span>
                    {refund.status === "PENDING" && <div className="admin-inline-actions"><button className="admin-button admin-button--green" type="button" disabled={busy} onClick={() => void resolveRefund(refund, "SUCCEEDED")}>Đã hoàn tại cổng</button><button className="admin-button admin-button--quiet" type="button" disabled={busy} onClick={() => void resolveRefund(refund, "FAILED")}>Đánh dấu thất bại</button></div>}
                  </article>
                ))}
                {!refunds.length && <p className="admin-empty">Chưa có phiếu hoàn tiền.</p>}
              </div>
            </section>
          )}
        </main>
      </div>
    </section>
  );
}

function OrderTable({
  orders,
  onStatus,
  onRefund,
  busy,
}: {
  orders: AdminOrder[];
  onStatus: (order: AdminOrder, status: string) => Promise<void>;
  onRefund?: (order: AdminOrder, paymentId: string, amountVnd: number) => Promise<void>;
  busy: boolean;
}) {
  return (
    <div className="admin-table-wrap">
      <table className="admin-table">
        <thead><tr><th>Đơn / khách</th><th>Loại đơn</th><th>Trạng thái</th><th>Tổng tiền</th><th>Thao tác</th></tr></thead>
        <tbody>
          {orders.map((order) => (
            <tr key={order.id}>
              <td><strong>{order.code}</strong><small>{order.user.fullName} · {order.user.phone ?? order.user.email}</small><small>{new Date(order.createdAt).toLocaleString("vi-VN")}</small></td>
              <td>{order.fulfillmentType === "PICKUP" ? "Đến lấy" : "Giao hàng"}<small>{order.paymentMethod === "COD" ? "COD" : "Online"}</small></td>
              <td><span className={`admin-status admin-status--${order.status.toLowerCase()}`}>{orderLabels[order.status] ?? order.status}</span></td>
              <td><strong>{formatVnd(order.totalVnd)}</strong></td>
              <td><OrderActions order={order} onStatus={onStatus} onRefund={onRefund} busy={busy} /></td>
            </tr>
          ))}
          {!orders.length && <tr><td colSpan={5} className="admin-empty">Chưa có đơn hàng.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function OrderActions({
  order,
  onStatus,
  onRefund,
  busy,
}: {
  order: AdminOrder;
  onStatus: (order: AdminOrder, status: string) => Promise<void>;
  onRefund?: (order: AdminOrder, paymentId: string, amountVnd: number) => Promise<void>;
  busy: boolean;
}) {
  const nextStatus =
    order.status === "CONFIRMED" ? "PREPARING"
      : order.status === "PREPARING" ? "READY_FOR_PICKUP"
        : order.status === "READY_FOR_PICKUP" && order.fulfillmentType === "PICKUP" ? "COMPLETED"
          : null;
  const refundPayment = order.payments.find((payment) =>
    (payment.status === "PAID" || payment.status === "PARTIALLY_REFUNDED") &&
    payment.amountVnd > payment.refunds
      .filter((refund) => refund.status === "PENDING" || refund.status === "SUCCEEDED")
      .reduce((sum, refund) => sum + refund.amountVnd, 0),
  );
  const refundableAmount = refundPayment
    ? refundPayment.amountVnd - refundPayment.refunds
      .filter((refund) => refund.status === "PENDING" || refund.status === "SUCCEEDED")
      .reduce((sum, refund) => sum + refund.amountVnd, 0)
    : 0;
  return (
    <div className="admin-table-actions">
      {nextStatus && <button className="admin-text-button" type="button" disabled={busy} onClick={() => void onStatus(order, nextStatus)}>{nextStatus === "PREPARING" ? "Bắt đầu pha" : nextStatus === "READY_FOR_PICKUP" ? "Món sẵn sàng" : "Đã giao khách"}</button>}
      {["CONFIRMED", "PREPARING", "READY_FOR_PICKUP", "SHIPPER_ASSIGNED"].includes(order.status) && <button className="admin-text-button admin-text-button--danger" type="button" disabled={busy} onClick={() => void onStatus(order, "CANCELLED")}>Hủy đơn</button>}
      {refundPayment && onRefund && <button className="admin-text-button" type="button" disabled={busy} onClick={() => {
        const amount = window.prompt(`Số tiền hoàn (tối đa ${refundableAmount}):`, String(refundableAmount));
        if (!amount || !/^\d+$/.test(amount)) return;
        void onRefund(order, refundPayment.id, Number(amount));
      }}>Tạo phiếu hoàn</button>}
    </div>
  );
}
