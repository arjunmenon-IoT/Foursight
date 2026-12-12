/** Ranks every listed stock from the strongest buy to the strongest avoid. Server only. */
import { unstable_cache } from "next/cache";
import { symbols } from "@/app/components/symbols";
import { dayPrices, putCalls, resets, weekFilings, weekHeadlines, yearRanges } from "./bulk";
import { mentionFinder } from "./mentions";
import { marketMood } from "./mood";
import { buyAt, rankScore, THIN_CR, verdictOf, type Ranking, type RankRow, type Readings } from "./rank-score";
import { scale } from "./score";
import { deals, QUOTE_PAGE } from "./sources";

const DAY = 86_400_000;
const round = (n: number, places = 0) => Math.round(n * 10 ** places) / 10 ** places;

async function build(): Promise<Ranking> {
  const now = Date.now();
  const missing: string[] = [];
  const or = <T,>(what: string, p: Promise<T>): Promise<T | null> =>
    p.catch((e) => {
      console.warn("ranking:", what, e instanceof Error ? e.message : e);
      missing.push(what);
      return null;
    });

  // Without today's prices and those of three months ago there is nothing to rank by.
  const [today, before] = await Promise.all([dayPrices(now), dayPrices(now - 91 * DAY)]);
  const [years, pcrs, reset, filed, heads, big, mood] = await Promise.all([
    or("year highs and lows", yearRanges(today.date)),
    or("options", putCalls(today.date)),
    or("splits and bonuses", resets(Date.parse(before.date), now)),
    or("filings", weekFilings(now)),
    or("headlines", weekHeadlines(now)),
    or("big deals", deals()),
    or("market mood", marketMood()),
  ]);

  const told = new Map<string, { up: number; down: number }>();
  const count = (symbol: string, tone: number) => {
    const t = told.get(symbol) ?? { up: 0, down: 0 };
    if (tone > 0) t.up++;
    if (tone < 0) t.down++;
    told.set(symbol, t);
  };
  // A company often files the same event several times, so each tone counts once.
  for (const key of new Set((filed ?? []).map((f) => `${f.tone} ${f.symbol}`))) count(key.slice(key.indexOf(" ") + 1), parseInt(key));
  const about = mentionFinder(new Set(pcrs?.keys() ?? []));
  for (const h of heads ?? []) {
    if (!h.tone || QUOTE_PAGE.test(h.title)) continue;
    const symbol = about(h.title);
    if (symbol) count(symbol, h.tone);
  }
  const net = new Map<string, number>();
  for (const d of big ?? []) net.set(d.symbol, (net.get(d.symbol) ?? 0) + ((d.side === "BUY" ? 1 : -1) * d.quantity * d.price) / 1e7);

  const listed = (symbols as any[]).map((s) => String(s.Scrip)).filter((s) => today.rows.has(s));
  // A split we couldn't check for would read as a crash, so without that list nobody gets a trend.
  const moved = (s: string) => {
    const then = before.rows.get(s);
    return reset && then && !reset.has(s) ? (today.rows.get(s)!.close / then.close - 1) * 100 : null;
  };
  const all = listed.map(moved).filter((x) => x !== null).sort((a, b) => a - b);
  const typical = all.length ? all[all.length >> 1] : 0;

  const score = mood?.score ?? null;
  const buy = buyAt(score);
  const rows = listed.map((symbol) => {
    const p = today.rows.get(symbol)!;
    const year = years?.get(symbol);
    const move = moved(symbol);
    const r: Readings = {
      trend: move === null ? null : round(move - typical, 1),
      range: year ? round(scale(p.close, year.low, year.high)) : null,
      up: told.get(symbol)?.up ?? 0,
      down: told.get(symbol)?.down ?? 0,
      pcr: pcrs?.has(symbol) ? round(pcrs.get(symbol)!, 2) : null,
      deals: net.get(symbol) ? round(net.get(symbol)!, 1) : null,
      thin: p.crore < THIN_CR,
    };
    return { symbol, price: p.close, changePct: p.prev > 0 ? round((p.close / p.prev - 1) * 100, 2) : 0, ...r, exact: rankScore(r), crore: p.crore };
  });
  // Ties go to the stock that trades more.
  rows.sort((a, b) => b.exact - a.exact || b.crore - a.crore);
  return {
    date: today.date,
    rows: rows.map(({ exact, crore: _, ...r }, i): RankRow => ({ ...r, rank: i + 1, score: Math.round(exact), verdict: verdictOf(Math.round(exact), buy) })),
    mood: score,
    buyAt: buy,
    missing,
  };
}

/** Kept for half an hour and shared by everyone. Throws when the price files can't be read. */
export const ranking = unstable_cache(build, ["ranking-v1"], { revalidate: 1800 });
