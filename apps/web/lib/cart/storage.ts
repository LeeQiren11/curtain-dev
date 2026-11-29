"use client";

/** 购物车（T09）：仅存 sku_id 与数量，不存价格（价格由数据库算，不信任前端）。 */

export type CartItem = { sku_id: string; qty: number };

const KEY = "cart";

function read(): CartItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : [];
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((x): x is CartItem => x && typeof x === "object" && typeof (x as CartItem).sku_id === "string" && typeof (x as CartItem).qty === "number")
      .map((x) => ({ sku_id: x.sku_id, qty: Math.max(1, Math.floor(x.qty)) }));
  } catch {
    return [];
  }
}

function write(items: CartItem[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(KEY, JSON.stringify(items));
  window.dispatchEvent(new Event("cart:change"));
}

/** 供 useSyncExternalStore 订阅购物车变化 */
export function subscribeCart(onChange: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener("cart:change", onChange);
  window.addEventListener("storage", onChange);
  return () => {
    window.removeEventListener("cart:change", onChange);
    window.removeEventListener("storage", onChange);
  };
}

const emptyCart: CartItem[] = [];
let rawSnapshot: string | null | undefined;
let snapshot = emptyCart;

export function getEmptyCartSnapshot() {
  return emptyCart;
}

export function getCartSnapshot(): CartItem[] {
  if (typeof window === "undefined") return emptyCart;
  try {
    const raw = window.localStorage.getItem(KEY);
    if (raw !== rawSnapshot) {
      rawSnapshot = raw;
      snapshot = raw ? read() : emptyCart;
    }
    return snapshot;
  } catch {
    return emptyCart;
  }
}

export function getCart(): CartItem[] {
  return read();
}

export function addToCart(skuId: string, qty: number): CartItem[] {
  const items = read();
  const idx = items.findIndex((x) => x.sku_id === skuId);
  const target = idx >= 0 ? items[idx] : undefined;
  if (target) target.qty += qty;
  else items.push({ sku_id: skuId, qty });
  write(items);
  return items;
}

export function setQty(skuId: string, qty: number): CartItem[] {
  const items = read().map((x) => (x.sku_id === skuId ? { ...x, qty: Math.max(1, Math.floor(qty)) } : x));
  write(items);
  return items;
}

export function removeFromCart(skuId: string): CartItem[] {
  const items = read().filter((x) => x.sku_id !== skuId);
  write(items);
  return items;
}

export function clearCart(): void {
  write([]);
}
