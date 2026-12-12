/** Puts the sources together into the market's mood and one stock's. Server only. */
import { companyName } from "../names";
import { titleCase } from "../text";
import { marketScore, scale, stockScore, type MarketMood, type MoodInput, type StockMood } from "./score";
import { deals, filings, flows, indexRows, marketNews, options, stockNews } from "./sources";

const orNull = <T,>(p: Promise<T>): Promise<T | null> =>
  p.catch((e) => {
    console.warn("sentiment:", e instanceof Error ? e.message : e);
    return null;
  });

const signedPct = (n: number) => `${n >= 0 ? "+" : "−"}${Math.abs(n).toFixed(1)}%`;
const crore = (n: number) => `${n >= 0 ? "+" : "−"}₹${Math.abs(Math.round(n)).toLocaleString("en-IN")} Cr`;

/** Null when nothing loaded at all. */
export async function marketMood(): Promise<MarketMood | null> {
  const [ix, flow, nifty, bank, big, news] = await Promise.all([
    orNull(indexRows()),
    orNull(flows()),
    orNull(options("NIFTY", "Indices", "Nifty 50")),
    orNull(options("BANKNIFTY", "Indices", "Bank Nifty")),
    orNull(deals()),
    orNull(marketNews()),
  ]);
  if (!ix && !flow && !nifty && !news) return null;
  const vix = ix?.["INDIA VIX"];
  const n50 = ix?.["NIFTY 50"];
  const n500 = ix?.["NIFTY 500"];
  const traded = n500 ? n500.advances + n500.declines : 0;
  const input = (id: string, name: string, note: string, value: string | null, score: number | null): MoodInput => ({ id, name, note, value, score: score === null || Number.isNaN(score) ? null : Math.round(score) });

  const inputs = [
    input("vix", "India VIX", "Expected swings, within its past-year range", vix ? vix.last.toFixed(2) : null, vix ? scale(vix.last, vix.yearHigh, vix.yearLow) : null),
    input("momentum", "Momentum", "Nifty 50 over the past month", n50 ? signedPct(n50.monthPct) : null, n50 ? scale(n50.monthPct, -6, 6) : null),
    input("strength", "Price strength", "Nifty 50 within its past-year range", n50 ? `${Math.round(scale(n50.last, n50.yearLow, n50.yearHigh))}%` : null, n50 ? scale(n50.last, n50.yearLow, n50.yearHigh) : null),
    input("breadth", "Breadth", "Nifty 500 stocks rising and falling", n500 && traded ? `${n500.advances} up, ${n500.declines} down` : null, n500 && traded ? scale(n500.advances / traded, 0.25, 0.75) : null),
    input("fii", "Foreign investors", "Net buying on the latest day", flow ? crore(flow.fii) : null, flow ? scale(flow.fii, -5000, 5000) : null),
    input("pcr", "Put-call ratio", "Nifty puts for each call, nearest expiry", nifty ? nifty.pcr.toFixed(2) : null, nifty ? scale(nifty.pcr, 0.6, 1.4) : null),
  ];
  return {
    score: marketScore(inputs),
    inputs,
    flows: flow,
    options: [nifty, bank].filter((x) => x !== null),
    deals: (big ?? []).slice(0, 6),
    news: news && news.slice(0, 8),
    asOf: Date.now(),
  };
}

/** Null when neither news nor filings could be read. */
export async function stockMood(symbol: string): Promise<StockMood | null> {
  const name = titleCase(companyName(symbol));
  const [news, filed, opts, big] = await Promise.all([
    orNull(stockNews(symbol, name)),
    orNull(filings(symbol)),
    orNull(options(symbol, "Equity", name)),
    orNull(deals()),
  ]);
  if (!news && !filed) return null;
  const read = [...(news ?? []).slice(0, 20), ...(filed ?? []).slice(0, 10)];
  return {
    symbol,
    score: stockScore(read, opts?.pcr ?? null),
    up: read.filter((i) => i.tone > 0).length,
    down: read.filter((i) => i.tone < 0).length,
    news: news && news.slice(0, 5),
    filings: filed && filed.slice(0, 3),
    options: opts,
    deals: (big ?? []).filter((d) => d.symbol === symbol).slice(0, 3),
    asOf: Date.now(),
  };
}
