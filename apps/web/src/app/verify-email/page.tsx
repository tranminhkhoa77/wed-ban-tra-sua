"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api-client";
import { Icon } from "@/components/icon";

function VerifyEmailForm() {
  const params = useSearchParams();
  const router = useRouter();
  const [email, setEmail] = useState(params.get("email") ?? "");
  const [code, setCode] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function verify(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      await apiRequest("/auth/verify-email", { method: "POST", body: { email, code } });
      setMessage("Email đã xác minh thành công. Đăng nhập để tiếp tục.");
      window.setTimeout(() => router.push("/login"), 1100);
    } catch (verifyError) {
      setError(verifyError instanceof Error ? verifyError.message : "Không thể xác minh email.");
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setError("");
    setMessage("");
    try {
      await apiRequest("/auth/resend-verification", { method: "POST", body: { email } });
      setMessage("Nếu tài khoản cần xác minh, email mới sẽ được gửi.");
    } catch (resendError) {
      setError(resendError instanceof Error ? resendError.message : "Không thể gửi lại mã.");
    }
  }

  return (
    <section className="auth-page auth-page--simple">
      <div className="auth-simple-card">
        <span className="account-placeholder__crown">✉</span>
        <span className="eyebrow">THÊM MỘT BƯỚC BẢO VỆ</span>
        <h1>Xác minh email</h1>
        <p>Nhập mã 6 chữ số trong email xác minh. Khi chạy thử ở máy cá nhân, mở <a href="http://localhost:8025" target="_blank" rel="noreferrer">Mailpit</a> để xem thư.</p>
        <form className="auth-form" onSubmit={verify}>
          <label className="form-field"><span>Email</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required autoComplete="email" /></label>
          <label className="form-field"><span>Mã xác minh</span><input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required placeholder="000000" /></label>
          {error && <p className="form-error" role="alert">{error}</p>}
          {message && <p className="form-success" role="status">{message}</p>}
          <button className="button button--primary auth-submit" disabled={busy}>{busy ? "Đang xác minh..." : "Xác minh email"} <Icon name="arrow" size={18} /></button>
        </form>
        <button className="auth-resend" type="button" onClick={() => void resend()}>Gửi lại mã xác minh</button>
        <Link className="auth-simple-link" href="/login">Quay lại đăng nhập</Link>
      </div>
    </section>
  );
}

export default function VerifyEmailPage() {
  return <Suspense fallback={<section className="auth-page auth-page--simple"><div className="auth-simple-card">Đang mở biểu mẫu xác minh...</div></section>}><VerifyEmailForm /></Suspense>;
}
