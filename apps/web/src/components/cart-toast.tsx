"use client";

import { useCart } from "@/components/cart-context";

export function CartToast() {
  const { addedMessage, clearMessage } = useCart();
  if (!addedMessage) return null;
  return (
    <button className="cart-toast" type="button" onClick={clearMessage}>
      <span>✓</span> {addedMessage}
    </button>
  );
}
