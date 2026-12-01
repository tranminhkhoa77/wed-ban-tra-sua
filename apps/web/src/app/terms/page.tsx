import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = { title: "Điều khoản sử dụng" };

export default function TermsPage() {
  return (
    <section className="section terms-page">
      <div className="container terms-card">
        <span className="eyebrow">MINH KHOA VUA TRÀ SỮA</span>
        <h1>Điều khoản sử dụng</h1>
        <p>Đây là bản thông tin cơ bản cho giai đoạn thử nghiệm của website. Trước khi mở bán chính thức, chủ cửa hàng cần bổ sung điều khoản bán hàng, giao nhận, đổi trả và chính sách quyền riêng tư phù hợp với hoạt động thực tế.</p>
        <h2>Tài khoản</h2>
        <p>Khách hàng cung cấp thông tin chính xác, giữ bảo mật thông tin đăng nhập và chỉ sử dụng tài khoản của mình.</p>
        <h2>Đơn hàng thử nghiệm</h2>
        <p>Phiên bản hiện tại hỗ trợ đơn đến lấy tại cửa hàng và thanh toán tiền mặt khi nhận món. Giá, tồn kho và thời gian chuẩn bị được cửa hàng xác nhận khi tiếp nhận đơn.</p>
        <h2>Hỗ trợ</h2>
        <p>Liên hệ cửa hàng qua thông tin hotline được cập nhật trên website khi thông tin khai trương chính thức sẵn sàng.</p>
        <Link className="text-link" href="/register">Quay lại đăng ký</Link>
      </div>
    </section>
  );
}
