"use client";

import Image from "next/image";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { Icon } from "@/components/icon";
import { useCart } from "@/components/cart-context";

const links = [
  { href: "/", label: "Trang chủ" },
  { href: "/menu", label: "Thực đơn" },
  { href: "/#cau-chuyen", label: "Câu chuyện Vua" },
  { href: "/#cua-hang", label: "Cửa hàng" },
];

export function SiteHeader() {
  const pathname = usePathname();
  const { totalItems } = useCart();
  const [darkMode, setDarkMode] = useState(false);

  useEffect(() => {
    const savedTheme = window.localStorage.getItem("minh-khoa-theme");
    if (savedTheme === "dark") document.documentElement.dataset.theme = "dark";
    else delete document.documentElement.dataset.theme;
    setDarkMode(savedTheme === "dark");
  }, []);

  function toggleTheme() {
    const next = document.documentElement.dataset.theme === "dark" ? "light" : "dark";
    document.documentElement.dataset.theme = next;
    window.localStorage.setItem("minh-khoa-theme", next);
    setDarkMode(next === "dark");
  }

  return (
    <header className="site-header">
      <div className="site-header__inner">
        <Link className="brand-lockup" href="/" aria-label="Minh Khoa Vua Trà Sữa - Trang chủ">
          <Image src="/brand/logo.svg" alt="" width={54} height={54} priority unoptimized />
          <span className="brand-lockup__text">
            <strong>MINH KHOA</strong>
            <small>VUA TRÀ SỮA</small>
          </span>
        </Link>
        <nav className="desktop-nav" aria-label="Điều hướng chính">
          {links.map((link) => (
            <Link
              key={link.href}
              className={pathname === link.href ? "desktop-nav__link is-active" : "desktop-nav__link"}
              href={link.href}
            >
              {link.label}
            </Link>
          ))}
        </nav>
        <div className="site-header__actions">
          <Link className="header-search" href="/menu" aria-label="Tìm món yêu thích">
            <Icon name="search" />
          </Link>
          <button
            className="header-search theme-toggle"
            type="button"
            onClick={toggleTheme}
            aria-label={darkMode ? "Bật giao diện sáng" : "Bật giao diện tối"}
            title={darkMode ? "Giao diện sáng" : "Giao diện tối"}
          >
            <Icon name={darkMode ? "sun" : "moon"} />
          </button>
          <Link className="header-search header-account" href="/account" aria-label="Tài khoản của tôi">
            <Icon name="user" />
          </Link>
          <Link className="header-order-button" href="/menu">
            Đặt món <Icon name="arrow" size={17} />
          </Link>
          <Link className="header-cart" href="/cart" aria-label={`Giỏ hàng, ${totalItems} món`}>
            <Icon name="bag" />
            {totalItems > 0 && <span className="header-cart__count">{totalItems}</span>}
          </Link>
        </div>
      </div>
    </header>
  );
}
