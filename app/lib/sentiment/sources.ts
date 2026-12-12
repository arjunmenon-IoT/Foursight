/**
 * Where the mood data comes from: NSE's public website feeds and two news feeds. Server only.
 * Every answer is cached by Next.js and shared by all visitors, so these sites get a few
 * requests every few minutes however many people are looking. Each reader throws on failure;
 * mood.ts leaves out what didn't load.
 */
import { symbols } from "@/app/components/symbols";
import { marketOpen } from "../market-hours";
import { titleCase } from "../text";
import { filingTone, toneOf, type Deal, type Item, type Options } from "./score";

// NSE leaves requests without a "Mozilla/5.0" prefix hanging. The rest says who we are.
export const HEADERS = { "User-Agent": "Mozilla/5.0 (compatible; Foursight/1.0)", Accept: "application/json, application/xml, text/xml" };

async function get(url: string, revalidate: number): Promise<Response> {
  const res = await fetch(url, { headers: HEADERS, next: { revalidate }, signal: AbortSignal.timeout(8000) });
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res;
}

const nse = async (path: string, revalidate: number): Promise<any> => (await get(`https://www.nseindia.com/api/${path}`, revalidate)).json();

const num = (v: unknown): number => {
  const n = typeof v === "string" ? parseFloat(v.replace(/,/g, "")) : (v as number);
  return Number.isFinite(n) ? n : NaN;
};

/** Only web links from the feeds are ever put on a page. */
const safeLink = (url: unknown) => (typeof url === "string" && /^https:\/\//.test(url) ? url : "");

/** Prices move during the day; after the close they don't. */
const live = () => (marketOpen() ? 180 : 1800);

/* ─── NSE ─────────────────────────────────────────────────────────────── */

export type IndexRow = { last: number; changePct: number; yearHigh: number; yearLow: number; monthPct: number; advances: number; declines: number };

export async function indexRows(): Promise<Record<"INDIA VIX" | "NIFTY 50" | "NIFTY 500", IndexRow | undefined>> {
  const d = await nse("allIndices", live());
  const pick = (name: string): IndexRow | undefined => {
    const r = (d?.data ?? []).find((x: any) => x?.index === name);
    if (!r || !(num(r.last) > 0)) return undefined;
    return {
      last: num(r.last),
      changePct: num(r.percentChange),
      yearHigh: num(r.yearHigh),
      yearLow: num(r.yearLow),
      monthPct: num(r.perChange30d),
      advances: num(r.advances),
      declines: num(r.declines),
    };
  };
  return { "INDIA VIX": pick("INDIA VIX"), "NIFTY 50": pick("NIFTY 50"), "NIFTY 500": pick("NIFTY 500") };
}

/** Net buying in the cash market on the latest day, in ₹ crore. Published each evening. */
export async function flows(): Promise<{ date: string; fii: number; dii: number }> {
  const rows: any[] = await nse("fiidiiTradeReact", 1800);
  const of = (k: string) => rows.find((r) => String(r?.category).startsWith(k));
  const out = { date: String(of("FII")?.date ?? ""), fii: num(of("FII")?.netValue), dii: num(of("DII")?.netValue) };
  if (Number.isNaN(out.fii) || Number.isNaN(out.dii)) throw new Error("No FII/DII figures");
  return out;
}

/** The nearest expiry's option chain, summed up. Null for a stock that has no options. */
export async function options(symbol: string, type: "Indices" | "Equity", name: string): Promise<Options | null> {
  const s = encodeURIComponent(symbol);
  const info = await nse(`option-chain-contract-info?symbol=${s}`, 21600);
  const expiry: string | undefined = info?.expiryDates?.[0];
  if (!expiry) return null;
  const d = await nse(`option-chain-v3?type=${type}&symbol=${s}&expiry=${encodeURIComponent(expiry)}`, live());
  const rows = (d?.records?.data ?? [])
    .map((r: any) => ({
      strike: num(r?.CE?.strikePrice ?? r?.PE?.strikePrice),
      call: num(r?.CE?.openInterest) || 0,
      put: num(r?.PE?.openInterest) || 0,
    }))
    .filter((r: any) => r.strike > 0) as { strike: number; call: number; put: number }[];
  const calls = rows.reduce((t, r) => t + r.call, 0);
  const puts = rows.reduce((t, r) => t + r.put, 0);
  if (!calls || !puts) return null;
  const payout = (at: number) => rows.reduce((t, r) => t + r.call * Math.max(0, at - r.strike) + r.put * Math.max(0, r.strike - at), 0);
  const best = (f: (r: (typeof rows)[number]) => number) => rows.reduce((a, b) => (f(b) > f(a) ? b : a)).strike;
  return {
    symbol,
    name,
    expiry,
    spot: num(d.records.underlyingValue),
    pcr: puts / calls,
    maxPain: best((r) => -payout(r.strike)),
    callWall: best((r) => r.call),
    putWall: best((r) => r.put),
  };
}

/**
 * The latest day's bulk and block deals, largest first. Each investor's buys and sells of a
 * stock are netted, and trading firms that ended the day about where they began are left out.
 */
export async function deals(): Promise<Deal[]> {
  const d = await nse("snapshot-capital-market-largedeal", 1800);
  const net = new Map<string, { symbol: string; client: string; date: string; net: number; gross: number; value: number }>();
  for (const x of [...(d?.BULK_DEALS_DATA ?? []), ...(d?.BLOCK_DEALS_DATA ?? [])]) {
    const qty = num(x?.qty);
    const price = num(x?.watp);
    if (!x?.symbol || !(qty > 0) || !(price > 0)) continue;
    const key = `${x.symbol}|${x.clientName}`;
    const e = net.get(key) ?? { symbol: String(x.symbol), client: String(x.clientName ?? ""), date: String(x.date ?? ""), net: 0, gross: 0, value: 0 };
    e.net += x.buySell === "SELL" ? -qty : qty;
    e.gross += qty;
    e.value += qty * price;
    net.set(key, e);
  }
  return [...net.values()]
    .filter((e) => Math.abs(e.net) > e.gross * 0.2)
    .map((e): Deal => ({ symbol: e.symbol, client: e.client, side: e.net < 0 ? "SELL" : "BUY", quantity: Math.abs(e.net), price: e.value / e.gross, date: e.date }))
    .sort((a, b) => b.quantity * b.price - a.quantity * a.price);
}

export const istDate = (t: number) => new Date(t).toLocaleDateString("en-GB", { timeZone: "Asia/Kolkata" }).replace(/\//g, "-");

/** What the company told the exchange in the past two weeks, newest first. */
export async function filings(symbol: string): Promise<Item[]> {
  const now = Date.now();
  const rows = await nse(
    `corporate-announcements?index=equities&symbol=${encodeURIComponent(symbol)}&from_date=${istDate(now - 14 * 86_400_000)}&to_date=${istDate(now)}`,
    900,
  );
  return (Array.isArray(rows) ? rows : [])
    .map((r: any): Item => {
      const title = String(r?.attchmntText || r?.desc || "").replace(/\s+/g, " ").trim();
      return { title, link: safeLink(r?.attchmntFile), source: String(r?.desc ?? "Filing"), time: Date.parse(`${r?.sort_date}`.replace(" ", "T") + "+05:30") || null, tone: filingTone(`${r?.desc ?? ""}: ${title}`) };
    })
    .filter((x) => x.title && x.link);
}

/* ─── News ────────────────────────────────────────────────────────────── */

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s: string) =>
  s
    .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&(#x[0-9a-f]+|#\d+|\w+);/gi, (m, e: string) => {
      if (e[0] !== "#") return ENTITIES[e.toLowerCase()] ?? m;
      const code = e[1].toLowerCase() === "x" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code <= 0x10ffff ? String.fromCodePoint(code) : "";
    })
    .replace(/\s+/g, " ")
    .trim();

/** Headlines from an RSS feed, newest first, the same headline once. */
export function parseRss(xml: string, source?: string): Item[] {
  const seen = new Set<string>();
  const out: Item[] = [];
  for (const [, body] of xml.matchAll(/<item>([\s\S]*?)<\/item>/g)) {
    const tag = (t: string) => decode(body.match(new RegExp(`<${t}[^>]*>([\\s\\S]*?)</${t}>`))?.[1] ?? "");
    const from = source ?? tag("source");
    let title = tag("title");
    // Google News ends each title with " - Publisher".
    if (!source && from && title.endsWith(` - ${from}`)) title = title.slice(0, -from.length - 3);
    const link = safeLink(tag("link"));
    const key = title.toLowerCase();
    if (!title || !link || seen.has(key)) continue;
    seen.add(key);
    out.push({ title, link, source: from, time: Date.parse(tag("pubDate")) || null, tone: toneOf(title) });
  }
  return out.sort((a, b) => (b.time ?? 0) - (a.time ?? 0));
}

export async function marketNews(): Promise<Item[]> {
  const res = await get("https://economictimes.indiatimes.com/markets/rssfeeds/1977021501.cms", 600);
  return parseRss(await res.text(), "The Economic Times");
}

/** Live price and quote pages that turn up among the headlines. */
export const QUOTE_PAGE = /\b(share|stock) price\b.*\b(live|today|quote|chart|history|nse|bse)\b|\bquote\b/i;

/**
 * A test for headlines about this company: its name or symbol as whole words, not counting
 * where they are part of another listed company's longer name ("ITC" in "ITC Hotels").
 */
export function aboutCompany(symbol: string, name: string): (title: string) => boolean {
  const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const whole = (s: string) => new RegExp(`(?<![\\w&])${esc(s)}(?![\\w&])`, "gi");
  const base = name.toLowerCase();
  const longer = symbols
    .filter((s: any) => s.Scrip !== symbol)
    .map((s: any) => titleCase(String(s["Company Name"] ?? "")))
    .filter((n: string) => n.length > name.length && ` ${n.toLowerCase()} `.includes(` ${base} `))
    .map(whole);
  const mine = [whole(name), whole(symbol)];
  return (title) => {
    const rest = longer.reduce((t: string, r: RegExp) => t.replace(r, " "), title);
    return mine.some((r) => rest.search(r) >= 0);
  };
}

/** The past week's headlines about the company. */
export async function stockNews(symbol: string, name: string): Promise<Item[]> {
  const q = encodeURIComponent(`"${name}" share when:7d`);
  const res = await get(`https://news.google.com/rss/search?q=${q}&hl=en-IN&gl=IN&ceid=IN:en`, 900);
  const about = aboutCompany(symbol, name);
  return parseRss(await res.text()).filter((i) => !QUOTE_PAGE.test(i.title) && about(i.title));
}
