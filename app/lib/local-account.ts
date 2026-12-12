import type { Holding, Order, PendingOrder } from "./api";

/**
 * The practice account. There's no sign-in: cash, holdings, orders and the watchlist live in
 * this browser's localStorage. Only api.ts reads and changes it, so pages don't know where it
 * is kept. Every change is one synchronous read, edit and write, so two tabs can't undo each
 * other's orders.
 */
export const ACCOUNT_KEY = "fs-account:v1";

/** What every practice account starts with, in rupees. */
export const START_CASH = 250_000;

export type LocalAccount = {
  name: string;
  cash: number;
  holdings: Holding[];
  /** Oldest first. */
  orders: (Order & { id: number; time: number })[];
  /** After-hours orders, oldest first. */
  pending: PendingOrder[];
  watch: string[];
  nextId: number;
};

const fresh = (): LocalAccount => ({ name: "", cash: START_CASH, holdings: [], orders: [], pending: [], watch: [], nextId: 1 });

const paisa = (n: number) => Math.round(n * 100) / 100;

export function readAccount(): LocalAccount {
  try {
    const saved = JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? "null");
    if (saved && typeof saved === "object") return { ...fresh(), ...saved };
  } catch {
    /* storage is blocked or the entry is damaged: a new account */
  }
  return fresh();
}

/** Edits the account and saves it. Throws when the browser won't store it, so no order is reported as done. */
export function updateAccount<T>(edit: (a: LocalAccount) => T): T {
  const a = readAccount();
  const out = edit(a);
  localStorage.setItem(ACCOUNT_KEY, JSON.stringify(a));
  document.documentElement.removeAttribute("data-fresh");
  return out;
}

/** Fills an order at `price`, or says why it can't. Changes `a` in place. */
export function fill(
  a: LocalAccount,
  o: { side: "BUY" | "SELL"; symbol: string; quantity: number; price: number; time: number },
): "ok" | "insufficient" {
  const value = paisa(o.quantity * o.price);
  const held = a.holdings.find((h) => h.symbol === o.symbol);
  if (o.side === "BUY") {
    if (value > a.cash) return "insufficient";
    a.cash = paisa(a.cash - value);
    if (held) {
      held.avgPrice = (held.quantity * held.avgPrice + value) / (held.quantity + o.quantity);
      held.quantity += o.quantity;
    } else {
      a.holdings.push({ symbol: o.symbol, quantity: o.quantity, avgPrice: o.price });
    }
  } else {
    if (!held || held.quantity < o.quantity) return "insufficient";
    a.cash = paisa(a.cash + value);
    held.quantity -= o.quantity;
    if (!held.quantity) a.holdings = a.holdings.filter((h) => h !== held);
  }
  a.orders.push({ id: a.nextId++, symbol: o.symbol, quantity: o.quantity, price: o.price, side: o.side, time: o.time });
  return "ok";
}

/** Back to the starting cash with no holdings or orders. The name and watchlist stay. */
export function resetAccount() {
  updateAccount((a) => {
    Object.assign(a, { ...fresh(), name: a.name, watch: a.watch });
  });
}
