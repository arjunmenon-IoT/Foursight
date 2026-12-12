/**
 * The buy-to-avoid ranking: how each stock's readings become one score. Plain data in, plain
 * data out, so the server and the page share it.
 *
 * The weights follow a check on past NSE files (Jan to Dec 2026): the three-month trend and the
 * place in the year's range said a little about the next month, the put-call ratio almost
 * nothing, and the one-month move and delivery share nothing, so those two are left out. News
 * couldn't be checked that way.
 */
import { scale } from "./score";

export type Verdict = "buy" | "hold" | "avoid";
export type RankRow = {
  symbol: string;
  /** Closing price and that day's change, in percent. */
  price: number;
  changePct: number;
  /** 1 is the strongest buy, the last is the strongest avoid. */
  rank: number;
  score: number;
  verdict: Verdict;
  /** Three-month return in percent, less the typical stock's. Null for new listings and after a split or bonus. */
  trend: number | null;
  /** Place between the year's low (0) and high (100). */
  range: number | null;
  /** Good and bad headlines and filings in the past week. */
  up: number;
  down: number;
  pcr: number | null;
  /** Net big deals on the latest day, in ₹ crore. */
  deals: number | null;
  /** Too little trading to buy or sell easily. Never ranked a buy. */
  thin: boolean;
};
export type Ranking = {
  /** The trading day the prices are from, YYYY-MM-DD. */
  date: string;
  rows: RankRow[];
  /** The market's mood, and the score a stock needs to be a buy in it. */
  mood: number | null;
  buyAt: number;
  /** Sources that didn't load, in words. Those readings count as neutral. */
  missing: string[];
};

export const WEIGHTS = { trend: 30, range: 20, news: 30, options: 10, deals: 10 };
export const AVOID_AT = 40;
/** Under this much trading a day, in ₹ crore, a stock is hard to get in and out of. */
export const THIN_CR = 1;

/** A fearful market asks more of a buy. */
export const buyAt = (mood: number | null) => (mood !== null && mood < 40 ? 65 : 60);

export type Readings = Pick<RankRow, "trend" | "range" | "up" | "down" | "pcr" | "deals" | "thin">;

/**
 * 0 to 100. A reading we don't have counts as neutral (50), so a stock only reaches either end
 * on evidence.
 */
export function rankScore(r: Readings): number {
  const s =
    WEIGHTS.trend * (r.trend === null ? 50 : scale(r.trend, -30, 30)) +
    WEIGHTS.range * (r.range ?? 50) +
    WEIGHTS.news * (50 + (50 * (r.up - r.down)) / (r.up + r.down + 2)) +
    WEIGHTS.options * (r.pcr === null ? 50 : scale(r.pcr, 0.3, 0.9)) +
    WEIGHTS.deals * (r.deals === null ? 50 : r.deals > 0 ? 100 : 0);
  const score = s / 100;
  return r.thin ? Math.min(score, 55) : score;
}

export const verdictOf = (score: number, buy: number): Verdict => (score >= buy ? "buy" : score <= AVOID_AT ? "avoid" : "hold");

/** The readings that moved the score most, in a few words, strongest first. */
export function reasons(r: RankRow): string[] {
  const out: [number, string][] = [];
  if (r.trend !== null) {
    const n = Math.round(Math.abs(r.trend));
    if (n >= 5) out.push([(WEIGHTS.trend * Math.min(n, 30)) / 30, `${n}% ${r.trend > 0 ? "ahead" : "behind"} over 3 months`]);
  }
  if (r.range !== null && r.range >= 75) out.push([(WEIGHTS.range * (r.range - 50)) / 50, "Near its year high"]);
  if (r.range !== null && r.range <= 25) out.push([(WEIGHTS.range * (50 - r.range)) / 50, "Near its year low"]);
  if (r.up !== r.down) {
    const good = r.up > r.down;
    out.push([(WEIGHTS.news * Math.abs(r.up - r.down)) / (r.up + r.down + 2), good ? "Good news" : "Bad news"]);
  }
  if (r.pcr !== null && r.pcr >= 0.8) out.push([WEIGHTS.options * 0.7, "Options lean up"]);
  if (r.pcr !== null && r.pcr <= 0.4) out.push([WEIGHTS.options * 0.7, "Options lean down"]);
  if (r.deals) out.push([WEIGHTS.deals, r.deals > 0 ? "Big buyer" : "Big seller"]);
  const words = out.sort((a, b) => b[0] - a[0]).map((x) => x[1]);
  if (r.thin) words.unshift("Rarely traded");
  return words.length ? words : ["Nothing stands out"];
}
