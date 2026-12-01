"use client";

import Link from "next/link";
import { useState, type FormEvent } from "react";
import { apiRequest } from "@/lib/api-client";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [requested, setRequested] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  async function requestCode(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      await apiRequest("/auth/forgot-password", { method: "POST", body: { email } });
      setRequested(true);
      setMessage("Nếu email có tài khoản, mã đặt lại mật khẩu sẽ được gửi. Xem Mailpit nếu đang chạy local.");
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : "Không thể gửi yêu cầu.");
    } finally {
      setBusy(false);
    }
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true);
    setError("");
    try {
      const result = await apiRequest<{ message: string }>("/auth/reset-password", {
        method: "POST",
        body: { email, code, password },
      });
      setMessage(result.message);
    } catch (resetError) {
      setError(resetError instanceof Error ? resetError.message : "Không thể cập nhật mật khẩu.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="auth-page auth-page--simple">
      <div className="auth-simple-card">
        <span className="account-placeholder__crown">♙</span>
        <span className="eyebrow">LẤY LẠI QUYỀN TRUY CẬP</span>
        <h1>Đặt lại mật khẩu</h1>
        <p>Nhập email để nhận mã dùng một lần, sau đó tạo mật khẩu mới.</p>
        {!requested ? (
          <form className="auth-form" onSubmit={requestCode}>
            <label className="form-field"><span>Email đăng ký</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required /></label>
            <button className="button button--primary auth-submit" disabled={busy}>{busy ? "Đang gửi..." : "Gửi mã đặt lại"}</button>
          </form>
        ) : (
          <form className="auth-form" onSubmit={resetPassword}>
            <label className="form-field"><span>Email</span><input type="email" value={email} onChange={(event) => setEmail(event.target.value)} required /></label>
            <label className="form-field"><span>Mã 6 chữ số</span><input inputMode="numeric" pattern="[0-9]{6}" maxLength={6} value={code} onChange={(event) => setCode(event.target.value.replace(/\D/g, "").slice(0, 6))} required /></label>
            <label className="form-field"><span>Mật khẩu mới</span><input type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" minLength={10} maxLength={128} required /></label>
            <button className="button button--primary auth-submit" disabled={busy}>{busy ? "Đang cập nhật..." : "Cập nhật mật khẩu"}</button>
          </form>
        )}
        {error && <p className="form-error" role="alert">{error}</p>}
        {message && <p className="form-success" role="status">{message}</p>}
        <Link className="auth-simple-link" href="/login">Quay lại đăng nhập</Link>
      </div>
    </section>
  );
}
