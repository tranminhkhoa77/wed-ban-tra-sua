"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { apiRequest } from "@/lib/api-client";
import { formatVnd } from "@/lib/catalog";

type PaymentResultData = {
  payment: {
    amountVnd: number;
    status: "PENDING" | "PAID" | "FAILED" | "EXPIRED" | "REFUNDED" | "PARTIALLY_REFUNDED";
    provider: string;
    order: { code: string; status: string };
  };
};

export default function PaymentResultPage() {
  const [paymentRef, setPaymentRef] = useState("");
  const [result, setResult] = useState<PaymentResultData["payment"] | null>(null);
  const [error, setError] = useState("");
  const [retrying, setRetrying] = useState(false);

  useEffect(() => {
    setPaymentRef(new URLSearchParams(window.location.search).get("paymentRef") ?? "");
  }, []);

  useEffect(() => {
    if (!paymentRef) return;
    let active = true;
    let attempts = 0;
    let timer: ReturnType<typeof setTimeout>;

    const refresh = async () => {
      try {
        const response = await apiRequest<PaymentResultData>(
          `/payments/by-reference/${encodeURIComponent(paymentRef)}`,
        );
        if (!active) return;
        setResult(response.payment);
        setError("");
        if (response.payment.status === "PENDING" && attempts < 5) {
          attempts += 1;
          timer = setTimeout(() => void refresh(), 3000);
        }
      } catch (requestError) {
        if (active) setError(requestError instanceof Error ? requestError.message : "Không tải được trạng thái thanh toán.");
      }
    };

    void refresh();
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [paymentRef]);

  const paid = result?.status === "PAID";
  async function retryPayment() {
    if (!result) return;
    setRetrying(true);
    setError("");
    try {
      const response = await apiRequest<{ payment: { checkoutUrl: string } }>(
        `/payments/orders/${encodeURIComponent(result.order.code)}/intent`,
        { method: "POST", body: { provider: result.provider } },
      );
      window.location.assign(response.payment.checkoutUrl);
    } catch (retryError) {
      setError(retryError instanceof Error ? retryError.message : "Không thể tạo lại giao dịch.");
      setRetrying(false);
    }
  }

  return (
    <section className="auth-page auth-page--simple">
      <div className="auth-simple-card order-success">
        <span className="order-success__icon">{paid ? "✓" : "₫"}</span>
        <span className="eyebrow">{paid ? "GIAO DỊCH ĐÃ XÁC NHẬN" : "TRẠNG THÁI THANH TOÁN"}</span>
        <h1>{paid ? "Thanh toán thành công!" : "Đang kiểm tra giao dịch"}</h1>
        {result && (
          <>
            <p>Mã đơn <strong>{result.order.code}</strong> · {result.provider}</p>
            <div className="order-success__total"><span>Tổng thanh toán</span><strong>{formatVnd(result.amountVnd)}</strong></div>
            {result.status === "PENDING" && <p>Cổng thanh toán chưa gửi xác nhận. Vui lòng chờ thêm; không thanh toán lần hai khi giao dịch còn đang xử lý.</p>}
            {result.status !== "PENDING" && result.status !== "PAID" && <p>Giao dịch chưa được xác nhận thành công. Hãy xem đơn hàng hoặc thử lại sau.</p>}
            {!paid && result.status !== "PENDING" && result.order.status === "PENDING_PAYMENT" && (
              <button className="button button--primary auth-submit" disabled={retrying} onClick={() => void retryPayment()} type="button">
                {retrying ? "Đang tạo giao dịch..." : "Thử thanh toán lại"}
                {!retrying && <Icon name="arrow" size={18} />}
              </button>
            )}
          </>
        )}
        {!result && !error && <p>Đang tải trạng thái thanh toán an toàn từ máy chủ...</p>}
        {error && <p className="form-error" role="alert">{error}</p>}
        <Link className="button button--primary auth-submit" href="/account">Xem đơn hàng của tôi <Icon name="arrow" size={18} /></Link>
        <Link className="auth-simple-link" href="/menu">Tiếp tục xem thực đơn</Link>
      </div>
    </section>
  );
}
