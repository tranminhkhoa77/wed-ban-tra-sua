"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth-context";
import { Icon } from "@/components/icon";
import { apiRequest } from "@/lib/api-client";
import { formatVnd } from "@/lib/catalog";

type ShipperProfile = {
  id: string;
  contactPhone: string;
  approvalStatus: "PENDING" | "APPROVED" | "REJECTED" | "SUSPENDED";
  availability: "OFFLINE" | "ONLINE" | "BUSY";
  vehicleType: string;
  vehiclePlate: string;
  rejectionReason: string | null;
};

type Delivery = {
  id: string;
  status: "OFFERED" | "ACCEPTED" | "ARRIVED_AT_STORE" | "PICKED_UP" | "IN_DELIVERY";
  offerExpiresAt: string | null;
  codAmountDueVnd: number;
  order: {
    code: string;
    customerNote: string;
    totalVnd: number;
    paymentMethod: string;
    addressSnapshot: unknown;
    items: { productName: string; quantity: number; sizeCode: string | null; note: string }[];
    user: { fullName: string; phone: string | null };
  };
};

type AddressSnapshot = {
  recipientName?: string;
  recipientPhone?: string;
  addressLine?: string;
  ward?: string;
  district?: string;
  city?: string;
  latitude?: number;
  longitude?: number;
};

const deliveryLabels: Record<string, string> = {
  OFFERED: "Đơn mới",
  ACCEPTED: "Đã nhận đơn",
  ARRIVED_AT_STORE: "Đã đến quán",
  PICKED_UP: "Đã lấy hàng",
  IN_DELIVERY: "Đang giao",
};

const applicationFields = [
  ["contactPhone", "Số điện thoại liên hệ", "0901234567"],
  ["governmentId", "CCCD/CMND", "12 chữ số"],
  ["driverLicense", "Số giấy phép lái xe", "Nhập số giấy phép"],
  ["vehicleType", "Loại xe", "Xe máy"],
  ["vehiclePlate", "Biển số xe", "59A1-123.45"],
  ["bankName", "Ngân hàng", "Tên ngân hàng"],
  ["bankAccountName", "Tên chủ tài khoản", "NGUYEN VAN A"],
  ["bankAccount", "Số tài khoản", "Chỉ dùng để chi trả thu nhập"],
  ["portraitUrl", "Link ảnh chân dung HTTPS (nếu có)", "https://..."],
  ["idFrontUrl", "Link ảnh CCCD mặt trước HTTPS (nếu có)", "https://..."],
  ["idBackUrl", "Link ảnh CCCD mặt sau HTTPS (nếu có)", "https://..."],
  ["driverLicenseUrl", "Link ảnh bằng lái HTTPS (nếu có)", "https://..."],
] as const;

const initialApplication = Object.fromEntries(applicationFields.map(([name]) => [name, ""])) as Record<
  (typeof applicationFields)[number][0],
  string
>;

export default function ShipperPage() {
  const router = useRouter();
  const { user, loading } = useAuth();
  const [profile, setProfile] = useState<ShipperProfile | null>(null);
  const [delivery, setDelivery] = useState<Delivery | null>(null);
  const [summary, setSummary] = useState({ unpaidEarningsVnd: 0, codHeldVnd: 0 });
  const [application, setApplication] = useState(initialApplication);
  const [deliveryOtp, setDeliveryOtp] = useState("");
  const [codCollected, setCodCollected] = useState("");
  const [failureReason, setFailureReason] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const lastLocationSentAt = useRef(0);

  const address = useMemo(() => {
    const snapshot = delivery?.order.addressSnapshot;
    if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot)) return null;
    return snapshot as AddressSnapshot;
  }, [delivery]);

  const loadShipperData = useCallback(async () => {
    try {
      const result = await apiRequest<{ profile: ShipperProfile; summary: typeof summary }>("/shipper/me");
      setProfile(result.profile);
      setSummary(result.summary);
      if (result.profile.approvalStatus === "APPROVED") {
        const active = await apiRequest<{ delivery: Delivery | null }>("/shipper/deliveries/current");
        setDelivery(active.delivery);
      }
    } catch (requestError) {
      if (requestError instanceof Error && "status" in requestError && requestError.status === 404) {
        setProfile(null);
        return;
      }
      setError(requestError instanceof Error ? requestError.message : "Không tải được dữ liệu shipper.");
    }
  }, []);

  useEffect(() => {
    if (!loading && !user) router.replace("/login?next=/shipper");
  }, [loading, user, router]);

  useEffect(() => {
    if (user) void loadShipperData();
  }, [user, loadShipperData]);

  useEffect(() => {
    if (!profile || profile.approvalStatus !== "APPROVED") return;
    const poll = window.setInterval(() => {
      setNow(Date.now());
      void loadShipperData();
    }, 5000);
    return () => window.clearInterval(poll);
  }, [profile, loadShipperData]);

  useEffect(() => {
    if (!profile || profile.approvalStatus !== "APPROVED" || profile.availability === "OFFLINE") return;
    if (!navigator.geolocation) {
      setError("Trình duyệt này không hỗ trợ chia sẻ GPS.");
      return;
    }
    const watchId = navigator.geolocation.watchPosition(
      (position) => {
        if (Date.now() - lastLocationSentAt.current < 10_000) return;
        lastLocationSentAt.current = Date.now();
        void apiRequest("/shipper/location", {
          method: "POST",
          body: {
            latitude: position.coords.latitude,
            longitude: position.coords.longitude,
            accuracyM: position.coords.accuracy,
          },
        }).catch((locationError: unknown) => {
          setError(locationError instanceof Error ? locationError.message : "Không gửi được vị trí GPS.");
        });
      },
      () => setError("Không lấy được GPS. Hãy cấp quyền vị trí để nhận đơn."),
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 15_000 },
    );
    return () => navigator.geolocation.clearWatch(watchId);
  }, [profile]);

  async function submitApplication(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ profile: ShipperProfile }>("/shipper/register", {
        method: "POST",
        body: application,
      });
      setProfile(result.profile);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Không gửi được hồ sơ shipper.");
    } finally {
      setBusy(false);
    }
  }

  async function setOnline(online: boolean) {
    setBusy(true);
    setError("");
    try {
      let coordinates: { latitude: number; longitude: number; accuracyM: number } | undefined;
      if (online) {
        const position = await new Promise<GeolocationPosition>((resolve, reject) => {
          navigator.geolocation.getCurrentPosition(resolve, reject, { enableHighAccuracy: true, timeout: 15_000 });
        });
        coordinates = {
          latitude: position.coords.latitude,
          longitude: position.coords.longitude,
          accuracyM: position.coords.accuracy,
        };
      }
      await apiRequest("/shipper/availability", {
        method: "PATCH",
        body: { online, ...coordinates },
      });
      await loadShipperData();
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Không cập nhật được trạng thái nhận đơn.");
    } finally {
      setBusy(false);
    }
  }

  async function deliveryAction(path: string, method: "POST" | "PATCH", body?: unknown) {
    if (!delivery) return;
    setBusy(true);
    setError("");
    try {
      await apiRequest(path, { method, ...(body ? { body } : {}) });
      await loadShipperData();
      setDeliveryOtp("");
      setFailureReason("");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Không cập nhật được đơn giao.");
    } finally {
      setBusy(false);
    }
  }

  if (loading || !user) {
    return <section className="shipper-shell"><div className="shipper-card">Đang kiểm tra phiên đăng nhập...</div></section>;
  }

  if (!profile) {
    return (
      <main className="shipper-shell">
        <form className="shipper-card shipper-application" onSubmit={(event) => void submitApplication(event)}>
          <Link className="shipper-back" href="/">← Về trang chủ</Link>
          <span className="eyebrow">ĐỒNG HÀNH CÙNG NHÀ VUA</span>
          <h1>Đăng ký shipper</h1>
          <p>Hồ sơ cá nhân được mã hóa trên máy chủ. Tài khoản chỉ nhận đơn sau khi Admin duyệt.</p>
          <div className="shipper-form-grid">
            {applicationFields.map(([name, label, placeholder]) => (
              <label className="form-field" key={name}>
                <span>{label}</span>
                <input
                  autoComplete="off"
                  placeholder={placeholder}
                  required={!name.endsWith("Url")}
                  type={name === "bankAccount" || name === "governmentId" ? "password" : "text"}
                  value={application[name]}
                  onChange={(event) => setApplication((current) => ({ ...current, [name]: event.target.value }))}
                />
              </label>
            ))}
          </div>
          <p className="shipper-privacy">Ảnh giấy tờ cần nằm trên kho riêng tư HTTPS do cửa hàng quản lý; không dùng link công khai.</p>
          {error && <p className="form-error" role="alert">{error}</p>}
          <button className="button button--primary shipper-wide-button" disabled={busy} type="submit">
            {busy ? "Đang gửi hồ sơ..." : "Gửi hồ sơ xét duyệt"}
          </button>
        </form>
      </main>
    );
  }

  if (profile.approvalStatus !== "APPROVED") {
    return (
      <main className="shipper-shell">
        <section className="shipper-card shipper-status-card">
          <Link className="shipper-back" href="/">← Về trang chủ</Link>
          <span className="shipper-crown">♛</span>
          <span className="eyebrow">HỒ SƠ SHIPPER</span>
          <h1>{profile.approvalStatus === "PENDING" ? "Đang chờ duyệt" : profile.approvalStatus === "REJECTED" ? "Hồ sơ cần cập nhật" : "Tài khoản đang tạm khóa"}</h1>
          <p>{profile.rejectionReason || "Nhà Vua sẽ thông báo khi hồ sơ được xét duyệt."}</p>
          <p>{profile.vehicleType} · {profile.vehiclePlate} · {profile.contactPhone}</p>
        </section>
      </main>
    );
  }

  const offerSeconds = delivery?.offerExpiresAt
    ? Math.max(0, Math.ceil((new Date(delivery.offerExpiresAt).getTime() - now) / 1000))
    : null;
  const directionsUrl = address?.latitude !== undefined && address.longitude !== undefined
    ? `https://www.google.com/maps/dir/?api=1&destination=${address.latitude},${address.longitude}`
    : null;

  return (
    <main className="shipper-shell shipper-shell--app">
      <header className="shipper-topbar">
        <Link href="/" aria-label="Về trang chủ">♛ <span>MINH KHOA</span></Link>
        <span className={`shipper-live${profile.availability === "OFFLINE" ? "" : " is-online"}`}>
          {profile.availability === "OFFLINE" ? "Ngoại tuyến" : profile.availability === "BUSY" ? "Đang giao" : "Đang trực"}
        </span>
      </header>
      <section className="shipper-dashboard">
        <div className="shipper-welcome">
          <div><span className="eyebrow">KHU VỰC QUẬN 12</span><h1>Chào {user.fullName}</h1><p>{profile.vehiclePlate} · {profile.vehicleType}</p></div>
          <button
            className={`shipper-toggle${profile.availability !== "OFFLINE" ? " is-active" : ""}`}
            disabled={busy || profile.availability === "BUSY"}
            onClick={() => void setOnline(profile.availability === "OFFLINE")}
            type="button"
          >
            {profile.availability === "OFFLINE" ? "Bật nhận đơn" : profile.availability === "BUSY" ? "Đang giao đơn" : "Tắt nhận đơn"}
          </button>
        </div>
        <div className="shipper-earnings">
          <div><span>Thu nhập chờ đối soát</span><strong>{formatVnd(summary.unpaidEarningsVnd)}</strong></div>
          <div><span>COD đang giữ</span><strong>{formatVnd(summary.codHeldVnd)}</strong></div>
        </div>
        {error && <p className="form-error" role="alert">{error}</p>}
        {!delivery ? (
          <section className="shipper-card shipper-no-delivery">
            <span>🛵</span><h2>Chưa có đơn giao</h2><p>Khi online, hệ thống sẽ gửi đơn phù hợp trong phạm vi phục vụ.</p>
          </section>
        ) : (
          <section className="shipper-card shipper-delivery-card">
            <div className="shipper-delivery-heading">
              <div><span className="eyebrow">{delivery.order.code}</span><h2>{deliveryLabels[delivery.status]}</h2></div>
              {delivery.status === "OFFERED" && <span className="shipper-countdown">{offerSeconds}s</span>}
            </div>
            <div className="shipper-cod"><span>COD cần thu</span><strong>{formatVnd(delivery.codAmountDueVnd)}</strong></div>
            <div className="shipper-customer">
              <strong>{address?.recipientName ?? delivery.order.user.fullName}</strong>
              <a href={`tel:${address?.recipientPhone ?? delivery.order.user.phone ?? ""}`}>Gọi khách</a>
              <p>{address?.addressLine}, {address?.ward}, {address?.district}, {address?.city}</p>
              {directionsUrl && <a className="shipper-map-link" href={directionsUrl} rel="noreferrer" target="_blank">Mở chỉ đường Google Maps</a>}
              {delivery.order.customerNote && <p>Ghi chú: {delivery.order.customerNote}</p>}
            </div>
            <div className="shipper-order-items">
              <strong>Món trong đơn</strong>
              {delivery.order.items.map((item, index) => (
                <span key={`${item.productName}-${index}`}>{item.quantity} × {item.productName}{item.sizeCode ? ` · Size ${item.sizeCode}` : ""}{item.note ? ` · ${item.note}` : ""}</span>
              ))}
            </div>
            {delivery.status === "OFFERED" ? (
              <div className="shipper-action-row">
                <button className="shipper-button shipper-button--quiet" disabled={busy} onClick={() => void deliveryAction(`/shipper/deliveries/${delivery.id}/reject`, "POST")} type="button">Từ chối</button>
                <button className="shipper-button" disabled={busy || offerSeconds === 0} onClick={() => void deliveryAction(`/shipper/deliveries/${delivery.id}/accept`, "POST")} type="button">Nhận đơn</button>
              </div>
            ) : (
              <div className="shipper-actions">
                {delivery.status === "ACCEPTED" && <button className="shipper-button" disabled={busy} onClick={() => void deliveryAction(`/shipper/deliveries/${delivery.id}/status`, "PATCH", { status: "ARRIVED_AT_STORE" })} type="button">Đã đến quán</button>}
                {delivery.status === "ARRIVED_AT_STORE" && <button className="shipper-button" disabled={busy} onClick={() => void deliveryAction(`/shipper/deliveries/${delivery.id}/status`, "PATCH", { status: "PICKED_UP" })} type="button">Đã lấy hàng</button>}
                {delivery.status === "PICKED_UP" && <button className="shipper-button" disabled={busy} onClick={() => void deliveryAction(`/shipper/deliveries/${delivery.id}/status`, "PATCH", { status: "IN_DELIVERY" })} type="button">Bắt đầu giao</button>}
                {delivery.status === "IN_DELIVERY" && (
                  <>
                    <label className="form-field"><span>OTP khách cung cấp (4 số)</span><input inputMode="numeric" maxLength={4} value={deliveryOtp} onChange={(event) => setDeliveryOtp(event.target.value)} /></label>
                    {delivery.order.paymentMethod === "COD" && <label className="form-field"><span>Tiền COD đã thu</span><input inputMode="numeric" type="number" value={codCollected} onChange={(event) => setCodCollected(event.target.value)} /></label>}
                    <button className="shipper-button" disabled={busy || deliveryOtp.length !== 4} onClick={() => void deliveryAction(`/shipper/deliveries/${delivery.id}/status`, "PATCH", { status: "COMPLETED", deliveryOtp, ...(delivery.order.paymentMethod === "COD" ? { codCollectedVnd: Number(codCollected) } : {}) })} type="button">Xác nhận đã giao</button>
                    <label className="form-field"><span>Lý do giao thất bại</span><input value={failureReason} onChange={(event) => setFailureReason(event.target.value)} /></label>
                    <button className="shipper-button shipper-button--quiet" disabled={busy || failureReason.length < 3} onClick={() => void deliveryAction(`/shipper/deliveries/${delivery.id}/status`, "PATCH", { status: "FAILED", failedReason: failureReason })} type="button">Báo giao thất bại</button>
                  </>
                )}
              </div>
            )}
          </section>
        )}
        <button className="shipper-refresh" disabled={busy} onClick={() => void loadShipperData()} type="button"><Icon name="refresh" size={17} /> Làm mới đơn</button>
      </section>
    </main>
  );
}
