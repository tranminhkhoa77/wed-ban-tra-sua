"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { getProduct, priceFor, toppings as toppingCatalog } from "@/lib/catalog";

export type CartEntry = {
  key: string;
  slug: string;
  size: "M" | "L" | null;
  sugarPercent: number;
  iceLevel: string;
  toppingSlugs: string[];
  quantity: number;
  note: string;
};

type CartContextValue = {
  items: CartEntry[];
  totalItems: number;
  subtotalVnd: number;
  addedMessage: string;
  addItem: (entry: Omit<CartEntry, "key" | "quantity">, quantity?: number) => void;
  updateQuantity: (key: string, quantity: number) => void;
  removeItem: (key: string) => void;
  clearCart: () => void;
  clearMessage: () => void;
};

const CartContext = createContext<CartContextValue | null>(null);
const storageKey = "minh-khoa-cart-v1";
const allowedIceLevels = new Set(["Không đá", "Ít đá", "Vừa", "Nhiều đá"]);

function isCartEntry(value: unknown): value is CartEntry {
  if (typeof value !== "object" || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.key === "string" &&
    typeof entry.slug === "string" &&
    getProduct(entry.slug) !== undefined &&
    (entry.size === null || entry.size === "M" || entry.size === "L") &&
    typeof entry.sugarPercent === "number" &&
    [0, 30, 50, 70, 100].includes(entry.sugarPercent) &&
    typeof entry.iceLevel === "string" &&
    allowedIceLevels.has(entry.iceLevel) &&
    Array.isArray(entry.toppingSlugs) &&
    entry.toppingSlugs.every(
      (slug) => typeof slug === "string" && toppingCatalog.some((topping) => topping.slug === slug),
    ) &&
    typeof entry.quantity === "number" &&
    Number.isInteger(entry.quantity) &&
    entry.quantity > 0 &&
    typeof entry.note === "string" &&
    entry.note.length <= 180
  );
}

function itemTotal(entry: CartEntry): number {
  const product = getProduct(entry.slug);
  if (!product) return 0;
  const basePrice = priceFor(product, entry.size ?? "M");
  const toppingPrice = entry.toppingSlugs.reduce(
    (sum, slug) => sum + (toppingCatalog.find((topping) => topping.slug === slug)?.priceVnd ?? 0),
    0,
  );
  return (basePrice + toppingPrice) * entry.quantity;
}

export function CartProvider({ children }: { children: ReactNode }) {
  const [items, setItems] = useState<CartEntry[]>([]);
  const [ready, setReady] = useState(false);
  const [addedMessage, setAddedMessage] = useState("");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(storageKey);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (Array.isArray(parsed)) setItems(parsed.filter(isCartEntry));
      }
    } catch {
      window.localStorage.removeItem(storageKey);
    }
    setReady(true);
  }, []);

  useEffect(() => {
    if (ready) window.localStorage.setItem(storageKey, JSON.stringify(items));
  }, [items, ready]);

  useEffect(() => {
    if (!addedMessage) return;
    const timer = window.setTimeout(() => setAddedMessage(""), 2600);
    return () => window.clearTimeout(timer);
  }, [addedMessage]);

  const addItem = useCallback((entry: Omit<CartEntry, "key" | "quantity">, quantity = 1) => {
    const key = [
      entry.slug,
      entry.size ?? "fixed",
      entry.sugarPercent,
      entry.iceLevel,
      [...entry.toppingSlugs].sort().join(","),
      entry.note.trim(),
    ].join(":");
    setItems((current) => {
      const existing = current.find((item) => item.key === key);
      if (existing) {
        return current.map((item) =>
          item.key === key ? { ...item, quantity: item.quantity + quantity } : item,
        );
      }
      return [...current, { ...entry, key, quantity }];
    });
    setAddedMessage(`Đã thêm ${getProduct(entry.slug)?.name ?? "món ngon"} vào giỏ`);
  }, []);

  const updateQuantity = useCallback((key: string, quantity: number) => {
    if (quantity < 1) {
      setItems((current) => current.filter((item) => item.key !== key));
      return;
    }
    setItems((current) => current.map((item) => (item.key === key ? { ...item, quantity } : item)));
  }, []);

  const removeItem = useCallback((key: string) => {
    setItems((current) => current.filter((item) => item.key !== key));
  }, []);
  const clearCart = useCallback(() => setItems([]), []);

  const value = useMemo(
    () => ({
      items,
      totalItems: items.reduce((sum, item) => sum + item.quantity, 0),
      subtotalVnd: items.reduce((sum, item) => sum + itemTotal(item), 0),
      addedMessage,
      addItem,
      updateQuantity,
      removeItem,
      clearCart,
      clearMessage: () => setAddedMessage(""),
    }),
    [items, addedMessage, addItem, updateQuantity, removeItem, clearCart],
  );

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>;
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext);
  if (!context) throw new Error("useCart must be used inside CartProvider");
  return context;
}
