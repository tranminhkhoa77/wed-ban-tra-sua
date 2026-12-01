import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { CartProvider } from "@/components/cart-context";
import { AuthProvider } from "@/components/auth-context";
import { CartToast } from "@/components/cart-toast";
import { MobileNav } from "@/components/mobile-nav";
import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";
import "./globals.css";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: {
    default: "Minh Khoa Vua Trà Sữa | Trà sữa ngon Quận 12",
    template: "%s | Minh Khoa Vua Trà Sữa",
  },
  description:
    "Khám phá trà sữa ngon Quận 12 với menu 50 món, topping đa dạng và tuỳ chỉnh theo gu. Đặt ngay tại Minh Khoa Vua Trà Sữa.",
  applicationName: "Minh Khoa Vua Trà Sữa",
  keywords: ["trà sữa Quận 12", "trà sữa ngon Quận 12", "trà trái cây", "Minh Khoa Vua Trà Sữa"],
  openGraph: {
    title: "Minh Khoa Vua Trà Sữa — Ngai vàng của những ly trà sữa",
    description: "Chọn vị yêu thích, tuỳ chỉnh theo gu và đặt ly ngon nhà Vua.",
    locale: "vi_VN",
    type: "website",
  },
};

export const viewport: Viewport = {
  themeColor: "#fff6e9",
  width: "device-width",
  initialScale: 1,
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="vi">
      <body>
        <a className="skip-link" href="#main-content">Chuyển đến nội dung chính</a>
        <AuthProvider>
          <CartProvider>
            <SiteHeader />
            <main id="main-content">{children}</main>
            <SiteFooter />
            <MobileNav />
            <div className="toast-region" aria-live="polite">
              <CartToast />
            </div>
          </CartProvider>
        </AuthProvider>
      </body>
    </html>
  );
}
