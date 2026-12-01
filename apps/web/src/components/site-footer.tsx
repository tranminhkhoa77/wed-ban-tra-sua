import Image from "next/image";
import Link from "next/link";
import { Icon } from "@/components/icon";

export function SiteFooter() {
  return (
    <footer className="site-footer">
      <div className="container site-footer__main">
        <div className="site-footer__brand">
          <Link className="brand-lockup" href="/">
            <Image src="/brand/logo.svg" alt="" width={58} height={58} unoptimized />
            <span className="brand-lockup__text">
              <strong>MINH KHOA</strong>
              <small>VUA TRÀ SỮA</small>
            </span>
          </Link>
          <p>Trao ngai vàng cho những khoảnh khắc ngọt ngào mỗi ngày.</p>
          <div className="footer-socials" aria-label="Mạng xã hội">
            <a href="https://www.facebook.com/" target="_blank" rel="noreferrer" aria-label="Facebook">f</a>
            <a href="https://zalo.me/" target="_blank" rel="noreferrer" aria-label="Zalo">Z</a>
            <a href="https://www.tiktok.com/" target="_blank" rel="noreferrer" aria-label="TikTok">♪</a>
          </div>
        </div>
        <div>
          <h3>Khám phá</h3>
          <Link href="/menu">Thực đơn</Link>
          <Link href="/#cau-chuyen">Câu chuyện nhà Vua</Link>
          <Link href="/#uu-dai">Ưu đãi thành viên</Link>
        </div>
        <div>
          <h3>Hỗ trợ Thần dân</h3>
          <Link href="/account">Tài khoản của tôi</Link>
          <Link href="/cart">Giỏ hàng</Link>
          <span>Hotline & Zalo: [SĐT]</span>
        </div>
        <div className="site-footer__contact">
          <h3>Ghé thăm Vương quốc</h3>
          <p><Icon name="pin" size={17} /> [Số nhà, đường, phường], Quận 12, TP.HCM</p>
          <p>Mỗi ngày · 7:00 – 22:00</p>
          <span className="footer-open"><i /> Đang mở cửa</span>
        </div>
      </div>
      <div className="container site-footer__bottom">
        <span>© {new Date().getFullYear()} Minh Khoa Vua Trà Sữa</span>
        <span>Ngai vàng của những ly trà sữa</span>
      </div>
    </footer>
  );
}
