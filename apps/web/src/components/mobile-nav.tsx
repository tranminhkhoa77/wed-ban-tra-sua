"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Icon } from "@/components/icon";
import { useCart } from "@/components/cart-context";

const items = [
  { href: "/", label: "Trang chủ", icon: "home" as const },
  { href: "/menu", label: "Thực đơn", icon: "menu" as const },
  { href: "/cart", label: "Giỏ hàng", icon: "bag" as const },
  { href: "/account", label: "Tài khoản", icon: "user" as const },
];

export function MobileNav() {
  const pathname = usePathname();
  const { totalItems } = useCart();

  return (
    <nav className="mobile-nav" aria-label="Điều hướng trên điện thoại">
      {items.map((item) => {
        const active = pathname === item.href || (item.href === "/menu" && pathname.startsWith("/menu/"));
        return (
          <Link
            className={`mobile-nav__item${active ? " is-active" : ""}`}
            href={item.href}
            key={item.href}
            aria-current={active ? "page" : undefined}
          >
            <span className="mobile-nav__icon">
              <Icon name={item.icon} size={21} />
              {item.href === "/cart" && totalItems > 0 && <span className="mobile-nav__count">{totalItems}</span>}
            </span>
            <span>{item.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
