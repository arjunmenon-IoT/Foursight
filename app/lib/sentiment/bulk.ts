/**
 * Whole-market files for the ranking: one download covers every stock, so ranking them all
 * takes about fifteen requests, not thousands. Server only. Nothing here is cached: several
 * files are over Next.js's 2 MB limit, so rank.ts caches the finished ranking instead.
 */
import { inflateRawSync } from "node:zlib";
import { tradingDay } from "../market-hours";
import { HEADERS, istDate, parseRss } from "./sources";
import { filingTone, type Tone } from "./score";

async function get(url: string): Promise<Response> {
  for (let left = 1; ; left--) {
    try {
      const res = await fetch(url, { headers: HEADERS, cache: "no-store", signal: AbortSignal.timeout(12_000) });
      if (res.ok || res.status === 404 || !left) return res;
    } catch (e) {
      if (!left) throw e;
    }
  }
}

async function must(url: string): Promise<Response> {
  const res = await get(url);
  if (!res.ok) throw new Error(`${new URL(url).host} answered ${res.status}`);
  return res;
}

const ARCHIVE = "https://nsearchives.nseindia.com";
const DAY = 86_400_000;
const csv = (text: string) => text.split(/\r?\n/).map((l) => l.split(",").map((c) => c.replace(/"/g, "").trim()));
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
/** 2026-12-11 → 11122026 */
const dmy = (d: string) => d.slice(8) + d.slice(5, 7) + d.slice(0, 4);
// Ordinary shares, those settled trade by trade, and small companies' shares.
const SERIES = new Set(["EQ", "BE", "BZ", "SM", "ST"]);

export type DayPrice = { close: number; prev: number; crore: number };
export type DayPrices = { date: string; rows: Map<string, DayPrice> };

/** Every stock's prices for the last trading day on or before `from` that NSE has published. */
export async function dayPrices(from: number): Promise<DayPrices> {
  for (let back = 0; back < 10; back++) {
    const date = iso(from - back * DAY);
    if (!tradingDay(date)) continue;
    const res = await get(`${ARCHIVE}/products/content/sec_bhavdata_full_${dmy(date)}.csv`);
    if (res.status === 404) continue;
    if (!res.ok) throw new Error(`NSE prices answered ${res.status}`);
    const rows = new Map<string, DayPrice>();
    for (const r of csv(await res.text()).slice(1)) {
      const close = Number(r[8]);
      if (SERIES.has(r[1]) && close > 0) rows.set(r[0], { close, prev: Number(r[3]), crore: Number(r[11]) / 100 });
    }
    if (rows.size > 500) return { date, rows };
  }
  throw new Error("No recent NSE price file");
}

/** Each stock's high and low over the past year, adjusted for splits and bonuses. */
export async function yearRanges(date: string): Promise<Map<string, { high: number; low: number }>> {
  const res = await must(`${ARCHIVE}/content/CM_52_wk_High_low_${dmy(date)}.csv`);
  const out = new Map<string, { high: number; low: number }>();
  for (const r of csv(await res.text())) {
    const high = Number(r[2]);
    const low = Number(r[4]);
    if (SERIES.has(r[1]) && high > low && low > 0) out.set(r[0], { high, low });
  }
  return out;
}

/** The one file inside a zip archive. */
function unzip(b: Buffer): string {
  const end = b.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
  if (end < 0) throw new Error("Not a zip file");
  const dir = b.readUInt32LE(end + 16);
  const local = b.readUInt32LE(dir + 42);
  const start = local + 30 + b.readUInt16LE(local + 26) + b.readUInt16LE(local + 28);
  return inflateRawSync(b.subarray(start, start + b.readUInt32LE(dir + 20)), { maxOutputLength: 64 * 1024 * 1024 }).toString();
}

/** The put-call ratio of every stock that has options, for its nearest expiry. */
export async function putCalls(date: string): Promise<Map<string, number>> {
  const res = await must(`${ARCHIVE}/content/fo/BhavCopy_NSE_FO_0_0_0_${date.replace(/-/g, "")}_F_0000.csv.zip`);
  const [head, ...rows] = csv(unzip(Buffer.from(await res.arrayBuffer())));
  const at = (name: string) => {
    const i = head.indexOf(name);
    if (i < 0) throw new Error(`No ${name} in the options file`);
    return i;
  };
  const [type, sym, expiry, side, open] = ["FinInstrmTp", "TckrSymb", "XpryDt", "OptnTp", "OpnIntrst"].map(at);
  const near = new Map<string, { expiry: string; CE: number; PE: number }>();
  for (const r of rows) {
    if (r[type] !== "STO" || (r[side] !== "CE" && r[side] !== "PE")) continue;
    let e = near.get(r[sym]);
    if (!e || r[expiry] < e.expiry) near.set(r[sym], (e = { expiry: r[expiry], CE: 0, PE: 0 }));
    if (r[expiry] === e.expiry) e[r[side] as "CE" | "PE"] += Number(r[open]) || 0;
  }
  const out = new Map<string, number>();
  for (const [s, e] of near) if (e.CE && e.PE) out.set(s, e.PE / e.CE);
  return out;
}

const nse = async (path: string): Promise<any[]> => {
  const d = await (await must(`https://www.nseindia.com/api/${path}`)).json();
  if (!Array.isArray(d)) throw new Error("Unexpected answer from NSE");
  return d;
};

/** Stocks whose price was reset since `from` (split, bonus, rights, demerger), so old and new prices don't compare. */
export async function resets(from: number, to: number): Promise<Set<string>> {
  const rows = await nse(`corporates-corporateActions?index=equities&from_date=${istDate(from)}&to_date=${istDate(to)}`);
  return new Set(rows.filter((r) => /split|sub-?division|bonus|rights|demerger|consolidation|arrangement|capital reduction/i.test(String(r?.subject))).map((r) => String(r.symbol)));
}

export type Told = { symbol: string; tone: Tone; title: string };

/** Every filing of the past week that reads as good or bad news. */
export async function weekFilings(now: number): Promise<Told[]> {
  const rows = await nse(`corporate-announcements?index=equities&from_date=${istDate(now - 7 * DAY)}&to_date=${istDate(now)}`);
  return rows
    .map((r) => ({ symbol: String(r.symbol), title: String(r.attchmntText ?? ""), tone: filingTone(`${r.desc ?? ""}: ${r.attchmntText ?? ""}`) }))
    .filter((x) => x.tone !== 0);
}

const SEARCHES = [
  "NSE shares surge",
  "NSE shares jump",
  "NSE shares fall",
  "NSE shares slump",
  "Nifty stocks brokerages raise target price",
  "Nifty stocks brokerages cut target price",
  "shares bags order crore",
  "shares in focus order win crore",
  "net profit rises crore YoY shares",
  "net profit falls crore YoY shares",
  "shares SEBI penalty crore company",
];
const FEEDS = [
  "https://economictimes.indiatimes.com/markets/stocks/rssfeeds/2146842.cms",
  "https://www.livemint.com/rss/markets",
  "https://www.business-standard.com/rss/markets-106.rss",
  "https://www.thehindubusinessline.com/markets/stock-markets/feeder/default.rss",
];

/** The past week's market headlines from several searches and papers, each once. */
export async function weekHeadlines(now: number): Promise<{ title: string; tone: Tone }[]> {
  const urls = [...SEARCHES.map((q) => `https://news.google.com/rss/search?q=${encodeURIComponent(`${q} when:7d`)}&hl=en-IN&gl=IN&ceid=IN:en`), ...FEEDS];
  const lists = await Promise.all(
    urls.map((u) =>
      must(u)
        .then(async (r) => parseRss(await r.text(), u.includes("news.google") ? undefined : "paper"))
        .catch(() => null),
    ),
  );
  if (lists.filter(Boolean).length < urls.length / 2) throw new Error("Most news feeds didn't answer");
  const seen = new Map<string, { title: string; tone: Tone }>();
  for (const i of lists.flatMap((l) => l ?? [])) {
    if (!i.time || i.time > now - 7 * DAY) seen.set(i.title.toLowerCase(), { title: i.title, tone: i.tone });
  }
  return [...seen.values()];
}
