/**
 * Whole-market files for the ranking: one download covers every stock, so ranking them all
 * takes a few requests, not thousands. Server only. Only finished days are cached here: some of
 * the other files are over Next.js's 2 MB limit, so rank.ts caches what it makes of them.
 */
import { unstable_cache } from "next/cache";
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

/** One stock's finished day: symbol, open, high, low, close, previous close, shares, ₹ crore. */
export type DayRow = [string, number, number, number, number, number, number, number];

/**
 * Every stock's prices on one day, or null when there's no file (a holiday, or not out yet).
 * A finished day never changes, so it's kept for good and only new days are downloaded.
 */
async function day(date: string): Promise<DayRow[] | null> {
  const load = async () => {
    const res = await get(`${ARCHIVE}/products/content/sec_bhavdata_full_${dmy(date)}.csv`);
    // Throwing keeps "not out yet" from being remembered.
    if (res.status === 404) throw new Error("none");
    if (!res.ok) throw new Error(`NSE prices answered ${res.status}`);
    const rows = csv(await res.text())
      .slice(1)
      .filter((r) => SERIES.has(r[1]) && Number(r[8]) > 0)
      .map((r): DayRow => [r[0], Number(r[4]), Number(r[5]), Number(r[6]), Number(r[8]), Number(r[3]), Number(r[10]), Number(r[11]) / 100]);
    if (rows.length < 500) throw new Error("NSE price file is cut short");
    return rows;
  };
  try {
    return await unstable_cache(load, ["nse-day-v1", date], { revalidate: false })();
  } catch (e) {
    if (e instanceof Error && e.message === "none") return null;
    throw e;
  }
}

/** Every trading day's prices from `from` until `to`, oldest first. */
export async function history(from: number, to: number): Promise<{ date: string; rows: DayRow[] }[]> {
  const dates: string[] = [];
  for (let t = from; t <= to; t += DAY) if (tradingDay(iso(t))) dates.push(iso(t));
  const out: ({ date: string; rows: DayRow[] } | null)[] = dates.map(() => null);
  let next = 0;
  let failed = 0;
  const work = async () => {
    for (let i = next++; i < dates.length; i = next++) {
      const rows = await day(dates[i]).catch(() => {
        failed++;
        return null;
      });
      if (rows) out[i] = { date: dates[i], rows };
    }
  };
  await Promise.all(Array.from({ length: 8 }, work));
  // One lost day hardly moves an average; more than that and the numbers would be wrong.
  if (failed > 2) throw new Error(`${failed} NSE price files didn't load`);
  return out.filter((x) => x !== null);
}

export type Live = {
  date: string;
  time: number;
  prices: Map<string, { last: number; changePct: number; volume: number; crore: number }>;
  /** How many more contracts are open than yesterday, in percent. Null when it didn't load. */
  oi: Map<string, number> | null;
};

/** "11-Dec-2026 15:45:12", in India, as an instant and a date. */
function stamp(s: unknown) {
  const time = Date.parse(`${String(s).replace(/-/g, " ")} GMT+0530`);
  if (Number.isNaN(time)) throw new Error("No time on NSE's live prices");
  return { time, date: iso(time + 330 * 60_000) };
}

/** Every stock's price right now, and the open contracts on those with futures. Two requests. */
export async function live(): Promise<Live> {
  const url = "https://www.nseindia.com/api/live-analysis-";
  const [traded, open] = await Promise.all([
    must(`${url}stocksTraded`).then((r) => r.json()),
    must(`${url}oi-spurts-underlyings`)
      .then((r) => r.json())
      .catch(() => null),
  ]);
  const { time, date } = stamp(traded?.timestamp ?? traded?.total?.timestamp);
  const prices: Live["prices"] = new Map();
  for (const r of traded?.total?.data ?? []) {
    const last = Number(r?.lastPrice);
    const volume = Number(r?.totalTradedVolumecsv);
    if (SERIES.has(r?.series) && last > 0 && volume > 0) {
      prices.set(String(r.symbol), { last, changePct: Number(r.pchange) || 0, volume, crore: Number(r.totalTradedValuecsv) / 1e7 });
    }
  }
  if (!prices.size) throw new Error("NSE's live prices are empty");
  let oi: Live["oi"] = null;
  // Yesterday's open contracts say nothing about today's prices.
  if (Array.isArray(open?.data) && stamp(open.timestamp).date === date) {
    oi = new Map();
    for (const r of open.data) if (Number(r?.prevOI) > 0) oi.set(String(r.symbol), (100 * Number(r.changeInOI)) / Number(r.prevOI));
  }
  return { date, time, prices, oi };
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

/**
 * "SYMBOL 2026-11-30" for each day a stock's price was reset (split, bonus, rights, demerger), so
 * the prices before it can be brought in line.
 */
export async function resets(from: number, to: number): Promise<Set<string>> {
  const rows = await nse(`corporates-corporateActions?index=equities&from_date=${istDate(from)}&to_date=${istDate(to)}`);
  const out = new Set<string>();
  for (const r of rows) {
    if (!/split|sub-?division|bonus|rights|demerger|consolidation|arrangement|capital reduction/i.test(String(r?.subject))) continue;
    const t = Date.parse(`${String(r.exDate).replace(/-/g, " ")} UTC`);
    if (t) out.add(`${r.symbol} ${iso(t)}`);
  }
  return out;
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
