"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { useAuth } from "@/components/auth-context";
import { Icon } from "@/components/icon";
import { apiRequest } from "@/lib/api-client";

type Props = {
  mode: "login" | "register";
  redirectTo?: string;
};

const passwordRules = [
  { label: "10 ký tự trở lên", test: (value: string) => value.length >= 10 },
  { label: "Chữ hoa và chữ thường", test: (value: string) => /[a-z]/.test(value) && /[A-Z]/.test(value) },
  { label: "Có ít nhất một chữ số", test: (value: string) => /\d/.test(value) },
  { label: "Có ký tự đặc biệt", test: (value: string) => /[^A-Za-z0-9]/.test(value) },
];

export function AuthForm({ mode, redirectTo }: Props) {
  const isRegister = mode === "register";
  const router = useRouter();
  const { login } = useAuth();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [acceptedTerms, setAcceptedTerms] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (isRegister && password !== confirmPassword) {
      setError("Mật khẩu xác nhận chưa khớp.");
      return;
    }
    if (isRegister && !acceptedTerms) {
      setError("Bạn cần đồng ý với điều khoản để tạo tài khoản.");
      return;
    }

    setSubmitting(true);
    try {
      if (isRegister) {
        await apiRequest("/auth/register", {
          method: "POST",
          body: { fullName, email, phone, password, confirmPassword, acceptedTerms },
        });
        router.push(`/verify-email?email=${encodeURIComponent(email.trim().toLowerCase())}`);
        return;
      }
      const user = await login(identifier, password, rememberMe);
      router.push(redirectTo?.startsWith("/") ? redirectTo : user.role === "admin" ? "/account" : "/account");
      router.refresh();
    } catch (submitError) {
      setError(submitError instanceof Error ? submitError.message : "Không thể hoàn tất yêu cầu.");
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="auth-page">
      <div className="auth-card">
        <aside className="auth-visual">
          <Link className="brand-lockup" href="/">
            <span className="auth-crown">♛</span>
            <span className="brand-lockup__text"><strong>MINH KHOA</strong><small>VUA TRÀ SỮA</small></span>
          </Link>
          <div className="auth-visual__art">
            <span className="auth-visual__spark auth-visual__spark--one">✦</span>
            <span className="auth-visual__spark auth-visual__spark--two">✧</span>
            <div className="auth-cup" aria-hidden="true"><span>♛</span><i /><b>● ● ●</b></div>
          </div>
          <div className="auth-visual__copy">
            <span className="eyebrow">GÓC RIÊNG CỦA THẦN DÂN</span>
            <h2>{isRegister ? <>Gia nhập vương quốc<br /><em>vị ngon mỗi ngày</em></> : <>Chào mừng bạn<br /><em>trở lại nhà Vua</em></>}</h2>
            <p>Lưu món yêu thích, theo dõi đơn hàng và mở khoá những đặc quyền dành riêng cho bạn.</p>
            <div className="auth-visual__benefit"><span>✦</span> Tích điểm qua mỗi lần thưởng trà</div>
          </div>
          <span className="auth-visual__watermark">MK</span>
        </aside>
        <section className="auth-panel">
          <Link className="auth-back" href="/"><Icon name="arrow" size={16} /> Về trang chủ</Link>
          <div className="auth-panel__heading">
            <span className="eyebrow">{isRegister ? "TẠO TÀI KHOẢN THẦN DÂN" : "CỔNG VÀO VƯƠNG QUỐC"}</span>
            <h1>{isRegister ? "Đăng ký thành viên" : "Đăng nhập"}</h1>
            <p>{isRegister ? "Chỉ vài bước để mở khoá trải nghiệm riêng của bạn." : "Nhập thông tin để tiếp tục hành trình vị ngon."}</p>
          </div>
          <form className="auth-form" onSubmit={handleSubmit}>
            {isRegister && (
              <>
                <label className="form-field">
                  <span>Họ và tên</span>
                  <input value={fullName} onChange={(event) => setFullName(event.target.value)} autoComplete="name" required minLength={2} maxLength={100} placeholder="Tên của bạn" />
                </label>
                <label className="form-field">
                  <span>Email</span>
                  <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="email" required maxLength={254} placeholder="ban@email.com" />
                </label>
                <label className="form-field">
                  <span>Số điện thoại</span>
                  <input type="tel" value={phone} onChange={(event) => setPhone(event.target.value)} autoComplete="tel" required minLength={9} maxLength={20} placeholder="09xx xxx xxx" />
                </label>
              </>
            )}
            {!isRegister && (
              <label className="form-field">
                <span>Email hoặc số điện thoại</span>
                <input value={identifier} onChange={(event) => setIdentifier(event.target.value)} autoComplete="username" required maxLength={254} placeholder="Email hoặc 09xx xxx xxx" />
              </label>
            )}
            <label className="form-field">
              <span>Mật khẩu</span>
              <span className="password-input">
                <input aria-label="Mật khẩu" type={showPassword ? "text" : "password"} value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={isRegister ? "new-password" : "current-password"} required minLength={isRegister ? 10 : 1} maxLength={128} placeholder={isRegister ? "Tạo mật khẩu mạnh" : "Nhập mật khẩu"} />
                <button type="button" onClick={() => setShowPassword((current) => !current)} aria-label={showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"}>{showPassword ? "Ẩn" : "Hiện"}</button>
              </span>
            </label>
            {isRegister && password && (
              <div className="password-rules" aria-live="polite">
                {passwordRules.map((rule) => <span className={rule.test(password) ? "is-valid" : ""} key={rule.label}>{rule.test(password) ? "✓" : "○"} {rule.label}</span>)}
              </div>
            )}
            {isRegister ? (
              <>
                <label className="form-field">
                  <span>Xác nhận mật khẩu</span>
                  <input type={showPassword ? "text" : "password"} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} autoComplete="new-password" required minLength={10} maxLength={128} placeholder="Nhập lại mật khẩu" />
                </label>
                <label className="check-field"><input type="checkbox" checked={acceptedTerms} onChange={(event) => setAcceptedTerms(event.target.checked)} /><span>Tôi đồng ý với <Link href="/terms">Điều khoản sử dụng</Link> và chính sách bảo mật.</span></label>
              </>
            ) : (
              <div className="auth-form__options">
                <label className="check-field"><input type="checkbox" checked={rememberMe} onChange={(event) => setRememberMe(event.target.checked)} /><span>Ghi nhớ đăng nhập</span></label>
                <Link href="/forgot-password">Quên mật khẩu?</Link>
              </div>
            )}
            {error && <p className="form-error" role="alert">{error}</p>}
            <button className="button button--primary auth-submit" type="submit" disabled={submitting}>
              {submitting ? "Đang xử lý..." : isRegister ? "Tạo tài khoản" : "Đăng nhập"}
              {!submitting && <Icon name="arrow" size={18} />}
            </button>
          </form>
          <p className="auth-switch">
            {isRegister ? "Đã có tài khoản?" : "Lần đầu ghé thăm?"}{" "}
            <Link href={isRegister ? "/login" : "/register"}>{isRegister ? "Đăng nhập" : "Tạo tài khoản"}</Link>
          </p>
          <p className="auth-security">♙ Thông tin của bạn được bảo vệ an toàn.</p>
        </section>
      </div>
    </div>
  );
}
