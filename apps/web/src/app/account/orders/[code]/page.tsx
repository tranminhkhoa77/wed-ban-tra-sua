"use client";

import Link from "next/link";
import { useParams } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { apiRequest } from "@/lib/api-client";
import { formatVnd } from "@/lib/catalog";

type Tracking = {
  id: string;
  status: string;
  deliveryFeeVnd: number;
  codAmountDueVnd: number;
  deliveryOtp: string;
  order: { code: string; status: string; paymentMethod: string; totalVnd: number };
  shipper: { fullName: string; phone: string | null; vehiclePlate: string } | null;
  location: { latitude: number; longitude: number; createdAt: string } | null;
};

const trackingSteps = [
  ["UNASSIGNED", "Đang tìm shipper"],
  ["OFFERED", "Đã điều phối"],
  ["ACCEPTED", "Shipper đã nhận"],
  ["ARRIVED_AT_STORE", "Đã đến quán"],
  ["PICKED_UP", "Đã lấy hàng"],
  ["IN_DELIVERY", "Đang giao"],
  ["COMPLETED", "Đã giao"],
];

export default function OrderTrackingPage() {
  const params = useParams<{ code: string }>();
  const code = params.code;
  const [tracking, setTracking] = useState<Tracking | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;
    let timer: ReturnType<typeof setInterval>;
    const refresh = async () => {
      try {
        const result = await apiRequest<{ delivery: Tracking }>(`/shipping/orders/${encodeURIComponent(code)}`);
        if (!active) return;
        setTracking(result.delivery);
        setError("");
        if (["COMPLETED", "FAILED", "CANCELLED"].includes(result.delivery.status)) clearInterval(timer);
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : "Không tải được trạng thái giao hàng.");
      }
    };
    timer = setInterval(() => void refresh(), 5000);
    void refresh();
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [code]);

  const currentStep = trackingSteps.findIndex(([status]) => status === tracking?.status);
  const positionUrl = tracking?.location
    ? `https://www.openstreetmap.org/?mlat=${tracking.location.latitude}&mlon=${tracking.location.longitude}#map=16/${tracking.location.latitude}/${tracking.location.longitude}`
    : null;

  return (
    <section className="section tracking-page">
      <div className="container">
        <Link className="text-link" href="/account"><Icon name="arrow" size={16} /> Quay lại tài khoản</Link>
        <div className="tracking-card">
          <span className="eyebrow">THEO DÕI ĐƠN GIAO</span>
          <h1>{tracking?.order.code ?? code}</h1>
          {error && <p className="form-error" role="alert">{error}</p>}
          {!tracking && !error && <p>Đang tải vị trí và trạng thái đơn...</p>}
          {tracking && (
            <>
              <div className="tracking-progress">
                {trackingSteps.map(([status, label], index) => (
                  <div className={`tracking-progress__step${index <= currentStep ? " is-active" : ""}`} key={status}>
                    <span>{index < currentStep ? "✓" : index + 1}</span><small>{label}</small>
                  </div>
                ))}
              </div>
              <div className="tracking-summary">
                <div><span>Phí giao</span><strong>{formatVnd(tracking.deliveryFeeVnd)}</strong></div>
                <div><span>COD cần thu</span><strong>{formatVnd(tracking.codAmountDueVnd)}</strong></div>
              </div>
              {tracking.codAmountDueVnd > 0 && (
                <div className="tracking-otp">
                  <span>Mã xác nhận giao cho shipper</span>
                  <strong aria-label="Mã OTP giao hàng">{tracking.deliveryOtp}</strong>
                  <small>Chỉ đọc mã này cho shipper khi đã nhận đủ món.</small>
                </div>
              )}
              {tracking.shipper && (
                <div className="tracking-shipper">
                  <span className="eyebrow">SHIPPER ĐỒNG HÀNH</span>
                  <strong>{tracking.shipper.fullName}</strong>
                  <span>{tracking.shipper.vehiclePlate}</span>
                  {tracking.shipper.phone && <a href={`tel:${tracking.shipper.phone}`}>Gọi shipper · {tracking.shipper.phone}</a>}
                  {tracking.location && <small>Vị trí cập nhật {new Date(tracking.location.createdAt).toLocaleTimeString("vi-VN")}</small>}
                  {positionUrl && <a href={positionUrl} rel="noreferrer" target="_blank">Xem vị trí trên bản đồ <Icon name="arrow" size={15} /></a>}
                </div>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
