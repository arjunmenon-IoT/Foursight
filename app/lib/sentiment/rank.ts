/**
 * Buy, hold or sell for every listed stock, worked out again each minute. Server only.
 *
 * Three layers, by how fast they change: finished days (`base`, half an hour), news (`told`, ten
 * minutes) and live prices (every minute). Putting them together is arithmetic.
 */
import { unstable_cache } from "next/cache";
import { symbols } from "@/app/components/symbols";
import { CLOSE_MIN, OPEN_MIN } from "../market-hours";
import { history, live, putCalls, resets, weekFilings, weekHeadlines, yearRanges, type Live } from "./bulk";
import { mentionFinder } from "./mentions";
import { marketMood } from "./mood";
import { buyAt, HOT_RSI, rankScore, THIN_CR, verdictOf, type Ranking, type RankRow, type Readings, type Sign, type Verdict } from "./rank-score";
import { scale } from "./score";
import { deals, QUOTE_PAGE } from "./sources";
import { compact, peek, rescale, start, step, type Compact, type Tech } from "./technicals";

const DAY = 86_400_000;
const round = (n: number, places = 0) => Math.round(n * 10 ** places) / 10 ** places;
/** Fewer finished days than this and the averages aren't worth reading. */
const ENOUGH_DAYS = 40;
const FUND = /mutual fund|\bamc\b.*\b(etf|fund)\b|\betfs?\b|exchange traded|\bbees\b|index fund/i;

/** Runs a source; if it fails, notes it in `missing` and goes on without. */
const soft =
  (missing: string[]) =>
  <T,>(what: string, p: Promise<T>): Promise<T | null> =>
    p.catch((e) => {
      console.warn("ranking:", what, e instanceof Error ? e.message : e);
      missing.push(what);
      return null;
    });

/* ─── Finished days ───────────────────────────────────────────────────── */

type Stock = {
  /** State after the last finished day, and after the one before it. */
  now: Compact;
  was: Compact | null;
  /** Price about three months ago, in today's terms. Null for new listings. */
  then: number | null;
  high: number | null;
  low: number | null;
  /** The last finished day. */
  last: { close: number; volume: number; crore: number };
  pcr: number | null;
};
export type Base = { date: string; resets: string[]; stocks: Record<string, Stock>; missing: string[] };

// Six digits are plenty, and keep the whole market under the cache's 2 MB.
const short = (s: Compact): Compact => {
  const out = { ...s };
  for (const k of Object.keys(out) as (keyof Compact)[]) if (k !== "dir") out[k] = Number(out[k].toPrecision(6));
  return out;
};

async function buildBase(): Promise<Base> {
  const now = Date.now();
  const missing: string[] = [];
  const or = soft(missing);
  const from = now - 95 * DAY;
  // Ahead as well as back, so a split on the coming days is known before its first price.
  const [days, reset] = await Promise.all([history(from, now), or("splits and bonuses", resets(from, now + 7 * DAY))]);
  const today = days.at(-1);
  if (!today || days.length < ENOUGH_DAYS) throw new Error("Not enough NSE price files");
  const [years, pcrs] = await Promise.all([or("year highs and lows", yearRanges(today.date)), or("options", putCalls(today.date))]);

  // Companies only: a fund that follows silver or an index has no news or owners of its own.
  const listed = new Set((symbols as any[]).filter((s) => !FUND.test(s["Company Name"]) && !/BEES$/.test(s.Scrip)).map((s) => String(s.Scrip)));
  const state = new Map<string, { now: Tech; was: Tech | null; then: number | null }>();
  const first = Date.parse(days[0].date);
  for (const d of days) {
    for (const [symbol, o, h, l, c, prev, v] of d.rows) {
      if (!listed.has(symbol)) continue;
      const bar = { o, h, l, c, v };
      const s = state.get(symbol);
      if (!s) {
        // Only stocks already trading at the start have three months to compare.
        state.set(symbol, { now: start(bar), was: null, then: Date.parse(d.date) - first <= 7 * DAY ? c : null });
        continue;
      }
      // On a split or bonus day, everything before it is brought to the new price.
      const f = reset?.has(`${symbol} ${d.date}`) && prev > 0 && o > 0 ? o / prev : 1;
      const before = f === 1 ? s.now : rescale(s.now, f);
      state.set(symbol, { now: step(before, bar), was: before, then: s.then && s.then * f });
    }
  }
  const stocks: Base["stocks"] = {};
  for (const [symbol, , , , close, , volume, crore] of today.rows) {
    const s = state.get(symbol);
    if (!s) continue;
    const year = years?.get(symbol);
    const pcr = pcrs?.get(symbol);
    stocks[symbol] = {
      now: short(compact(s.now)),
      was: s.was && short(compact(s.was)),
      // Without the list of splits, one would read as a crash, so nobody gets a trend.
      then: reset && s.then ? round(s.then, 2) : null,
      high: year?.high ?? null,
      low: year?.low ?? null,
      last: { close, volume, crore },
      pcr: pcr === undefined ? null : round(pcr, 2),
    };
  }
  return { date: today.date, resets: [...(reset ?? [])].filter((r) => r.slice(-10) > today.date), stocks, missing };
}
const base = unstable_cache(buildBase, ["ranking-base-v3"], { revalidate: 1800 });

/* ─── News and big deals ──────────────────────────────────────────────── */

export type Told = { news: Record<string, [up: number, down: number]>; deals: Record<string, number>; missing: string[] };

/** `large` is the stocks with options, which headlines name by one word. */
async function buildTold(large: string[]): Promise<Told> {
  const now = Date.now();
  const missing: string[] = [];
  const or = soft(missing);
  const [filed, heads, big] = await Promise.all([or("filings", weekFilings(now)), or("headlines", weekHeadlines(now)), or("big deals", deals())]);
  const news: Told["news"] = {};
  const count = (symbol: string, tone: number) => {
    const t = (news[symbol] ??= [0, 0]);
    if (tone > 0) t[0]++;
    if (tone < 0) t[1]++;
  };
  // A company often files the same event several times, so each tone counts once.
  for (const key of new Set((filed ?? []).map((f) => `${f.tone} ${f.symbol}`))) count(key.slice(key.indexOf(" ") + 1), parseInt(key));
  const about = mentionFinder(new Set(large));
  for (const h of heads ?? []) {
    if (!h.tone || QUOTE_PAGE.test(h.title)) continue;
    const symbol = about(h.title);
    if (symbol) count(symbol, h.tone);
  }
  const net: Told["deals"] = {};
  for (const d of big ?? []) net[d.symbol] = (net[d.symbol] ?? 0) + ((d.side === "BUY" ? 1 : -1) * d.quantity * d.price) / 1e7;
  return { news, deals: net, missing };
}
const told = unstable_cache(buildTold, ["ranking-told-v1"], { revalidate: 600 });

/* ─── Live prices on top ──────────────────────────────────────────────── */

/** How much of a normal day's trading is done by `t`: busiest in the first and last hour, 1 after the close. */
function shareOfDay(t: number): number {
  const ist = new Date(t + 330 * 60_000);
  const at = Math.max(0, (ist.getUTCHours() * 60 + ist.getUTCMinutes() - OPEN_MIN) / (CLOSE_MIN - OPEN_MIN));
  if (at >= 1) return 1;
  const points = [[0, 0.02], [0.16, 0.27], [0.84, 0.75], [1, 1]];
  const i = points.findIndex(([x]) => x > at);
  const [x0, y0] = points[i - 1];
  const [x1, y1] = points[i];
  return y0 + ((at - x0) / (x1 - x0)) * (y1 - y0);
}

const ORDER: Record<Verdict, number> = { buy: 0, hold: 1, sell: 2 };

/** One look at the whole market. `l` is null when live prices didn't load: the last close is used. */
export function combine(b: Base, n: Told, mood: number | null, l: Live | null, missing: string[]): Ranking {
  // Live prices go on top of the finished days before them. Once a day's file is out, the same
  // day's live prices must not be added to it a second time.
  const ahead = l && l.date > b.date ? l : null;
  const share = ahead ? shareOfDay(ahead.time) : 1;
  const reset = new Set(b.resets);
  const list = Object.entries(b.stocks).map(([symbol, s]) => {
    const q = ahead?.prices.get(symbol);
    // On a split's first day the old prices don't compare yet; its file that evening sorts it out.
    const split = !!ahead && reset.has(`${symbol} ${ahead.date}`);
    const on = ahead ? s.now : s.was;
    const price = q?.last ?? s.last.close;
    return {
      symbol,
      s,
      split,
      on,
      price,
      volume: ahead ? (q?.volume ?? 0) : s.last.volume,
      crore: ahead ? (q?.crore ?? 0) : s.last.crore,
      changePct: ahead ? (q?.changePct ?? 0) : on ? (price / on.c - 1) * 100 : 0,
      move: s.then && !split ? (price / s.then - 1) * 100 : null,
    };
  });
  const moves = list.flatMap((x) => (x.move === null ? [] : [x.move])).sort((x, y) => x - y);
  const typical = moves.length ? moves[moves.length >> 1] : 0;
  const buy = buyAt(mood);
  const current = l && l.date >= b.date ? l : null;

  const rows = list.map(({ symbol, s, split, on, price, volume, crore, changePct, move }) => {
    const t = on && !split && on.n >= ENOUGH_DAYS ? peek(on, price, volume, share) : null;
    const paid = volume > 0 ? (crore * 1e7) / volume : price;
    const [up, down] = n.news[symbol] ?? [0, 0];
    const oi = current?.oi?.get(symbol);
    // Near the average, one trade would flip it every minute.
    const today: Sign = Math.abs(price / paid - 1) < 0.003 ? 0 : price > paid ? 1 : -1;
    const r: Readings = {
      trend: move === null ? null : round(move - typical, 1),
      range: s.high && s.low && !split ? round(scale(price, s.low, s.high)) : null,
      up,
      down,
      pcr: s.pcr,
      oi: oi === undefined ? null : round(oi, 1),
      deals: n.deals[symbol] ? round(n.deals[symbol], 1) : null,
      // A normal day's trading, not just this morning's.
      thin: (s.now.vol * price) / 1e7 < THIN_CR,
      direction: t && t.direction,
      timing: !t ? null : t.rsi >= HOT_RSI ? "hot" : t.direction > 0 && t.rsi2 < 10 ? "dip" : null,
      today,
      busy: !!t && t.volume >= 1.5,
    };
    const exact = rankScore(r, changePct);
    const score = Math.round(exact);
    const row: RankRow = {
      symbol,
      price,
      changePct: round(changePct, 2),
      ...r,
      rank: 0,
      score,
      verdict: verdictOf(score, r, buy),
      stop: t && price > 2 * s.now.atr ? round(price - 2 * s.now.atr, 2) : null,
    };
    return { row, exact, traded: s.now.vol * price };
  });
  // Buys first and sells last, then by score. Ties go to the stock that trades more.
  rows.sort((x, y) => ORDER[x.row.verdict] - ORDER[y.row.verdict] || y.exact - x.exact || y.traded - x.traded);
  rows.forEach((x, i) => (x.row.rank = i + 1));
  return { date: ahead?.date ?? b.date, priceTime: current?.time ?? null, rows: rows.map((x) => x.row), mood, buyAt: buy, missing };
}

async function build(): Promise<Ranking> {
  const missing: string[] = [];
  const or = soft(missing);
  const b = await base();
  const large = Object.keys(b.stocks).filter((s) => b.stocks[s].pcr !== null);
  const [n, mood, l] = await Promise.all([
    or("news", told(large)),
    or("market mood", marketMood().then((m) => m ?? Promise.reject(new Error("no answer")))),
    or("live prices", live()),
  ]);
  return combine(b, n ?? { news: {}, deals: {}, missing: [] }, mood?.score ?? null, l, [...b.missing, ...(n?.missing ?? []), ...missing]);
}

// One look per server at a time, good for just under a minute: pages asking every minute get a
// new one, while any number of visitors costs NSE the same two requests.
const FRESH = 50_000;
let held: { at: number; look: Promise<Ranking> } | null = null;

/** The latest look at the whole market, under a minute old. Throws when the price files can't be read. */
export function ranking(): Promise<Ranking> {
  if (!held || Date.now() - held.at > FRESH) {
    const mine = { at: Date.now(), look: build() };
    held = mine;
    // A failure isn't kept: the next visitor tries again.
    mine.look.catch(() => {
      if (held === mine) held = null;
    });
  }
  return held.look;
}
