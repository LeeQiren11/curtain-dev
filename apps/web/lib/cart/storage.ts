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

// useSyncExternalStore 要求同一份数据返回同一个引用，否则 React 会无限重渲染并整页报错
// （"This page couldn't load"）。按 localStorage 原文缓存快照，原文不变就返回同一个数组。
const EMPTY: CartItem[] = [];
let cachedRaw: string | null | undefined;
let cachedItems: CartItem[] = EMPTY;

export function getCartSnapshot(): CartItem[] {
  if (typeof window === "undefined") return EMPTY;
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    raw = null;
  }
  if (raw !== cachedRaw) {
    cachedRaw = raw;
    const items = read();
    cachedItems = items.length === 0 ? EMPTY : items;
  }
  return cachedItems;
}

/** 服务端渲染与首次水合时的快照：固定为空数组（同一引用）。 */
export function getCartServerSnapshot(): CartItem[] {
  return EMPTY;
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
