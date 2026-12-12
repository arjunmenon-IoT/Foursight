"use client";
import { useEffect, useSyncExternalStore } from "react";
import { ACCOUNT_CHANGED, getPending, type PendingOrder } from "@/app/lib/api";
import { marketOpen } from "@/app/lib/market-hours";

/** Fired after an order is placed while the market is closed, so anything showing waiting orders reads them again. */
export const PENDING_CHANGED = "fs:pending-changed";

// One copy of the after-hours orders for the whole page: the menu, Portfolio, the stock
// page and order history read the same list, and one request serves them all.
let rows: PendingOrder[] | null = null;
let loading: Promise<void> | null = null;
let failed = false;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

function load() {
  if (loading) return loading;
  loading = getPending()
    .then((r) => {
      rows = r;
      failed = false;
    })
    .catch(() => {
      failed = true;
    })
    .finally(() => {
      loading = null;
      emit();
    });
  return loading;
}

/** Changes one order in place, as after a cancel, without reading the list again. */
export function setPendingStatus(id: number, status: PendingOrder["status"]) {
  if (!rows) return;
  rows = rows.map((r) => (r.id === id ? { ...r, status, doneAt: Date.now() } : r));
  emit();
}

const subscribe = (f: () => void) => {
  subs.add(f);
  return () => subs.delete(f);
};

/**
 * After-hours orders, newest first: null until they load (or when they couldn't).
 * Pass false to read nothing, as before a menu opens.
 */
export function usePending(enabled = true): PendingOrder[] | null {
  const list = useSyncExternalStore(subscribe, () => rows, () => null);
  useEffect(() => {
    if (!enabled) return;
    if (rows === null && !failed) load();
    const again = () => load();
    window.addEventListener(PENDING_CHANGED, again);
    window.addEventListener(ACCOUNT_CHANGED, again);
    // With the page left open past the open, reading the list is what fills waiting orders.
    const t = setInterval(() => {
      if (waiting(rows).length && marketOpen()) load();
    }, 60_000);
    return () => {
      clearInterval(t);
      window.removeEventListener(PENDING_CHANGED, again);
      window.removeEventListener(ACCOUNT_CHANGED, again);
    };
  }, [enabled]);
  return enabled ? list : null;
}

/** Orders still waiting for the open. */
export const waiting = (list: PendingOrder[] | null) => (list ?? []).filter((r) => r.status === "queued");
