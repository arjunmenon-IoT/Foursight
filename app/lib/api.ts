/**
 * The one place pages get their data: prices from the Foursight backend, and the practice
 * account (cash, holdings, orders, watchlist) from this browser (local-account.ts).
 *
 * Every page and component calls these functions instead of using axios
 * directly. Each function returns plain, typed data, so when the backend
 * changes its data source or response shapes, only the adapters in this
 * file need to change.
 */
import axios from "axios";

import { API_URL } from "./config";
import type { MarketMood, StockMood } from "./sentiment/score";
import type { Ranking, StockCheck } from "./sentiment/rank-score";
import { fill, readAccount, updateAccount } from "./local-account";
import { marketOpen, nextOpen } from "./market-hours";
export { API_URL };

/* ─── Types the UI works with ─────────────────────────────────────────── */

export type Quote = {
  symbol: string;
  ltp: number;
  open: number;
  high: number;
  low: number;
  prevClose: number;
  volume: number;
  change: number;
  changePct: number;
  lowerCircuit: number | null;
  upperCircuit: number | null;
  totalBuyQty: number;
  totalSellQty: number;
  time: number | null;
};

/** [unix ms, price] */
export type Point = [number, number];
export type Range = "1D" | "1W" | "1M" | "1Y";
export type Candles = Record<Range, Point[]>;

export type Mover = {
  symbol: string;
  name: string;
  ltp: number;
  change: number;
  changePct: number;
};

export type Movers = { gainers: Mover[]; losers: Mover[]; volume: Mover[] };
export type CapBucket = "large" | "mid" | "small";
export type MoversByCap = {
  gainers: Record<CapBucket, Mover[]>;
  losers: Record<CapBucket, Mover[]>;
};

export type IndexQuote = { name: string; value: number; change: number; changePct: number };

export type MarketCapRow = Mover & { marketCapCr: number | null; high52: number | null; low52: number | null };

export type Holding = { symbol: string; quantity: number; avgPrice: number };
export type Order = { id?: number; symbol: string; quantity: number; price: number; side: "BUY" | "SELL"; time: number | null };
export type Account = {
  holdings: Holding[];
  orders: Order[];
  invested: number;
  cash: number;
};
/** dayChange is per share, from the previous close. */
export type HoldingProfit = { symbol: string; ltp: number; profit: number; profitPerShare: number; dayChange: number; dayChangePct: number };
export type Profit = { overall: number; bySymbol: Record<string, HoldingProfit> };

export type WatchItem = { symbol: string; ltp: number; change: number; changePct: number };

export type DepthLevel = { price: number; qty: number };
export type Depth = { buy: DepthLevel[]; sell: DepthLevel[]; time: number | null };

/* ─── Plumbing ────────────────────────────────────────────────────────── */

async function post<T = any>(path: string, data?: unknown): Promise<T> {
  const res = await axios.post(API_URL + path, data);
  return res.data as T;
}

const num = (v: unknown, d = 0): number => {
  const n = typeof v === "string" ? parseFloat(v) : (v as number);
  return Number.isFinite(n) ? n : d;
};
const numOrNull = (v: unknown): number | null => {
  const n = typeof v === "string" ? parseFloat(v) : (v as number);
  return Number.isFinite(n) ? n : null;
};

/* ─── Adapters: backend shape → UI types ──────────────────────────────── */

function toMover(item: any): Mover | null {
  if (!item?.company || !item?.stats) return null;
  return {
    symbol: item.company.nseScriptCode,
    name: item.company.companyName ?? item.company.nseScriptCode,
    ltp: num(item.stats.ltp),
    change: num(item.stats.dayChange),
    changePct: num(item.stats.dayChangePerc),
  };
}
const movers = (items: any[] | undefined): Mover[] =>
  (items ?? []).map(toMover).filter((m): m is Mover => !!m && !!m.symbol);

function toPoints(candles: any[] | undefined): Point[] {
  return (candles ?? [])
    .filter((c) => Array.isArray(c) && c.length >= 2)
    // Timestamps come in seconds; leave them alone if they're already milliseconds.
    .map((c) => [num(c[0]) > 1e12 ? num(c[0]) : num(c[0]) * 1000, num(c[1])] as Point);
}

/* ─── Market data ─────────────────────────────────────────────────────── */

export async function getQuote(symbol: string): Promise<Quote> {
  const d = await post("/getStockQuote", { symbol: btoa(symbol) });
  const q = d?.stockQuote ?? {};
  return {
    symbol,
    ltp: num(q.ltp),
    open: num(q.open),
    high: num(q.high),
    low: num(q.low),
    prevClose: num(q.close),
    volume: num(q.volume),
    change: num(q.dayChange),
    changePct: num(q.dayChangePerc),
    lowerCircuit: numOrNull(q.lowPriceRange),
    upperCircuit: numOrNull(q.highPriceRange),
    totalBuyQty: num(q.totalBuyQty),
    totalSellQty: num(q.totalSellQty),
    time: numOrNull(q.tsInMillis),
  };
}

export async function getCandles(symbol: string): Promise<Candles> {
  const d = await post("/getCandles", { symbol: btoa(symbol) });
  // The live backend sends { dailyCandles: { candles } }; older responses nest
  // it one level deeper under data. Accept both until the new shape settles.
  const pick = (k: string) => d?.[k]?.candles ?? d?.[k]?.data?.candles;
  return {
    "1D": toPoints(pick("dailyCandles")),
    "1W": toPoints(pick("weeklyCandles")),
    "1M": toPoints(pick("monthlyCandles")),
    "1Y": toPoints(pick("yearlyCandles")),
  };
}

export async function getMovers(size = 10): Promise<Movers> {
  const d = await post("/topmovers", { size });
  return {
    gainers: movers(d?.TOP_GAINERS?.items),
    losers: movers(d?.TOP_LOSERS?.items),
    volume: movers(d?.TOP_VOLUME?.items),
  };
}

export async function getMoversByCap(): Promise<MoversByCap> {
  const d = await post("/getTopMovers");
  const bucket = (g: any) => ({
    large: movers(g?.LARGECAP?.items),
    mid: movers(g?.MIDCAP?.items),
    small: movers(g?.SMALLCAP?.items),
  });
  return { gainers: bucket(d?.TOP_GAINERS), losers: bucket(d?.TOP_LOSERS) };
}

export async function getIndices(): Promise<IndexQuote[]> {
  const d = await post("/getIndices");
  const map = d?.data?.exchangeAggRespMap;
  const pick = (name: string, v: any): IndexQuote | null =>
    v ? { name, value: num(v.value), change: num(v.dayChange), changePct: num(v.dayChangePerc) } : null;
  return [
    pick("Nifty 50", map?.NSE?.indexLivePointsMap?.NIFTY),
    pick("Sensex", map?.BSE?.indexLivePointsMap?.["1"]),
    pick("Bank Nifty", map?.NSE?.indexLivePointsMap?.BANKNIFTY),
    pick("Fin Nifty", map?.NSE?.indexLivePointsMap?.FINNIFTY),
    pick("Midcap Select", map?.NSE?.indexLivePointsMap?.NIFTYMIDSELECT),
  ].filter((x): x is IndexQuote => !!x);
}

export async function getMarketCapLeaders(): Promise<MarketCapRow[]> {
  const d = await post("/getMarketCap");
  return (d?.data?.records ?? [])
    .filter((r: any) => r?.nseScriptCode)
    .map((r: any) => ({
      symbol: r.nseScriptCode,
      name: r.companyName ?? r.nseScriptCode,
      ltp: num(r.livePriceDto?.ltp),
      change: num(r.livePriceDto?.dayChange),
      changePct: num(r.livePriceDto?.dayChangePerc),
      marketCapCr: r.marketCap ? num(r.marketCap) / 1e7 : null,
      high52: numOrNull(r.yearlyHighPrice),
      low52: numOrNull(r.yearlyLowPrice),
    }));
}

export async function getDepth(symbol: string): Promise<Depth> {
  const d = await post("/getOrderBook", { symbol });
  const book = d?.orderData ?? {};
  // buyBook and sellBook arrive as arrays or as objects keyed "0".."4".
  const lv = (arr: any) =>
    Object.values(arr ?? {})
      .map((x: any) => ({ price: num(x?.price), qty: num(x?.qty ?? x?.quantity) }))
      .filter((x) => x.price > 0);
  return { buy: lv(book.buyBook), sell: lv(book.sellBook), time: numOrNull(book.tsInMillis) };
}

/* ─── Sentiment (this site's own routes, app/api/sentiment) ───────────── */

export async function getMarketMood(): Promise<MarketMood> {
  return (await axios.get("/api/sentiment/market")).data;
}

export async function getStockMood(symbol: string): Promise<StockMood> {
  return (await axios.get(`/api/sentiment/stock/${encodeURIComponent(symbol)}`)).data;
}

export async function getRanking(): Promise<Ranking> {
  return (await axios.get("/api/sentiment/ranking")).data;
}

/** Buy, hold or sell for one stock. */
export async function getVerdict(symbol: string): Promise<StockCheck> {
  return (await axios.get(`/api/sentiment/verdict/${encodeURIComponent(symbol)}`)).data;
}

/* ─── Prices for the account ──────────────────────────────────────────── */

type LivePrice = { ltp: number; open: number; change: number; changePct: number; tradedAt: number };

const QUOTES_PER_REQUEST = 25;

/** Latest prices for several stocks at once. Symbols the server has no price for are left out. */
async function livePrices(symbols: string[]): Promise<Record<string, LivePrice>> {
  const out: Record<string, LivePrice> = {};
  const v2 = API_URL.replace(/\/api\/v1\/?$/, "/api/v2");
  const chunks: string[][] = [];
  for (let i = 0; i < symbols.length; i += QUOTES_PER_REQUEST) chunks.push(symbols.slice(i, i + QUOTES_PER_REQUEST));
  await Promise.all(
    chunks.map(async (c) => {
      const { data } = await axios.get(`${v2}/market/quotes?symbols=${c.map(encodeURIComponent).join(",")}`);
      for (const s of c) {
        const q = data?.quotes?.[s];
        if (!q || !(num(q.price) > 0)) continue;
        const traded = num(q.extra?.lastTradeTime) * 1000;
        out[s] = {
          ltp: num(q.price),
          open: num(q.open),
          change: num(q.change),
          changePct: num(q.changePct),
          tradedAt: traded || Date.parse(q.asOf) || Date.now(),
        };
      }
    }),
  );
  return out;
}

/* ─── Account (kept in this browser, see local-account.ts) ────────────── */

/** Fired after an order fills, so anything showing holdings can read them again. */
export const ACCOUNT_CHANGED = "fs:account-changed";

const istDay = (t: number) => new Date(t).toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" });

let settling: Promise<void> | null = null;

/**
 * Fills after-hours orders whose open has come. Nothing runs while Foursight is closed, so
 * this happens the next time the account is read: at that day's opening price on the same
 * day, or at the latest price when it's a later day. An order whose price can't be read now
 * keeps waiting.
 */
function settle(): Promise<void> {
  settling ??= settleDue()
    .catch(() => {})
    .finally(() => {
      settling = null;
    });
  return settling;
}

async function settleDue() {
  const opensAt = (o: PendingOrder) => nextOpen(new Date(o.createdAt)).getTime();
  const due = (o: PendingOrder) => o.status === "queued" && opensAt(o) <= Date.now();
  const symbols = [...new Set(readAccount().pending.filter(due).map((o) => o.symbol))];
  if (!symbols.length) return;
  const prices = await livePrices(symbols);
  const done = updateAccount((a) => {
    let n = 0;
    // Read again after the wait for prices: an order may have been cancelled or filled in another tab.
    for (const o of a.pending.filter(due)) {
      const q = prices[o.symbol];
      const opened = opensAt(o);
      // No trade since the open yet.
      if (!q || q.tradedAt < opened) continue;
      const sameDay = istDay(q.tradedAt) === istDay(opened) && q.open > 0;
      const price = sameDay ? q.open : q.ltp;
      const time = sameDay ? opened : Date.now();
      const ok = fill(a, { side: o.side, symbol: o.symbol, quantity: o.quantity, price, time }) === "ok";
      o.status = ok ? "filled" : "rejected";
      o.reason = ok ? null : o.side === "BUY" ? "insufficient_funds" : "insufficient_shares";
      o.price = ok ? price : null;
      o.doneAt = time;
      n++;
    }
    return n;
  });
  if (done) window.dispatchEvent(new Event(ACCOUNT_CHANGED));
}

/** Cash, holdings and the newest `orderLimit` orders, newest first (0 for none). */
export async function getAccount(orderLimit: number): Promise<Account> {
  await settle();
  const a = readAccount();
  return {
    holdings: a.holdings,
    orders: orderLimit ? a.orders.slice(-orderLimit).reverse() : [],
    invested: a.holdings.reduce((s, h) => s + h.quantity * h.avgPrice, 0),
    cash: a.cash,
  };
}

export type OrderPage = { orders: Order[]; nextBefore: number | null };

/** One page of order history, newest first. Pass the last page's nextBefore for older orders. */
export async function getOrders(before?: number, limit = 50): Promise<OrderPage> {
  await settle();
  const all = readAccount().orders.filter((o) => !before || o.id < before);
  const orders = all.slice(-limit).reverse();
  return { orders, nextBefore: all.length > limit ? orders[orders.length - 1].id : null };
}

export async function getProfit(): Promise<Profit> {
  await settle();
  const { holdings } = readAccount();
  const prices = await livePrices(holdings.map((h) => h.symbol));
  const bySymbol: Record<string, HoldingProfit> = {};
  let overall = 0;
  for (const h of holdings) {
    const q = prices[h.symbol];
    if (!q) continue;
    const profitPerShare = q.ltp - h.avgPrice;
    const profit = profitPerShare * h.quantity;
    overall += profit;
    bySymbol[h.symbol] = { symbol: h.symbol, ltp: q.ltp, profit, profitPerShare, dayChange: q.change, dayChangePct: q.changePct };
  }
  return { overall, bySymbol };
}

/** The watchlist with latest prices. A stock whose price can't be read stays on it, without one. */
export async function getWatchlist(): Promise<WatchItem[]> {
  const { watch } = readAccount();
  const prices = await livePrices(watch).catch((): Record<string, LivePrice> => ({}));
  return watch.map((symbol) => {
    const q = prices[symbol];
    return { symbol, ltp: q?.ltp ?? NaN, change: q?.change ?? 0, changePct: q?.changePct ?? 0 };
  });
}

export const isWatched = (symbol: string) => readAccount().watch.includes(symbol);

/** Adds a stock to the watchlist or takes it off. Throws when the browser can't save it. */
export function setWatched(symbol: string, on: boolean) {
  updateAccount((a) => {
    a.watch = a.watch.filter((s) => s !== symbol);
    if (on) a.watch.push(symbol);
  });
}

export type OrderResult = "ok" | "queued" | "insufficient" | "error";

/** Largest order, in whole shares. */
export const MAX_ORDER_QUANTITY = 100_000;

/** Fills at the live price while the market's open; otherwise the order waits for the next open. */
export async function placeOrder(side: "BUY" | "SELL", symbol: string, quantity: number): Promise<OrderResult> {
  if (!Number.isInteger(quantity) || quantity < 1 || quantity > MAX_ORDER_QUANTITY) return "error";
  try {
    await settle();
    const q = (await livePrices([symbol]))[symbol];
    if (!q) return "error";
    return updateAccount((a) => {
      const order = { side, symbol, quantity, price: q.ltp, time: Date.now() };
      if (marketOpen()) return fill(a, order);
      // Tried on a copy, so an order that couldn't fill even now is turned down straight away.
      if (fill(structuredClone(a), order) !== "ok") return "insufficient";
      a.pending.push({ id: a.nextId++, symbol, side, quantity, status: "queued", reason: null, price: null, createdAt: order.time, doneAt: null });
      return "queued";
    });
  } catch {
    return "error";
  }
}

/** An after-market order: placed while the market was closed, filled at the next open. */
export type PendingOrder = {
  id: number;
  symbol: string;
  side: "BUY" | "SELL";
  quantity: number;
  status: "queued" | "filled" | "cancelled" | "rejected";
  reason: string | null;
  price: number | null;
  createdAt: number;
  doneAt: number | null;
};

/** After-hours orders, waiting and finished, newest first. */
export async function getPending(): Promise<PendingOrder[]> {
  await settle();
  return readAccount().pending.reverse();
}

/** Cancels a waiting order. False when it had already filled or been cancelled. */
export async function cancelPending(id: number): Promise<boolean> {
  return updateAccount((a) => {
    const o = a.pending.find((p) => p.id === id);
    if (o?.status !== "queued") return false;
    o.status = "cancelled";
    o.doneAt = Date.now();
    return true;
  });
}
