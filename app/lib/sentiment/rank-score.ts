/**
 * Buy, hold or sell: how each stock's readings become one score, one verdict and a few plain
 * sentences. Plain data in, plain data out, so the server and the pages share it.
 *
 * A check on 14 months of NSE prices (Oct 2025 to Dec 2026, without the news part) shaped it.
 * The three-month trend and the place in the year's range said a little about the next month.
 * Chart signals didn't help to pick stocks, but leaving out buys that were falling or had run up
 * fast did. So the score picks, and the chart can only hold a buy back. Differences were small
 * (about 1% a month between buys and sells) and could partly be luck.
 */
import { scale } from "./score";

export type Verdict = "buy" | "hold" | "sell";
export type Sign = 1 | 0 | -1;
export type Readings = {
  /** Three-month return in percent, less the typical stock's. Null for new listings. */
  trend: number | null;
  /** Place between the year's low (0) and high (100). */
  range: number | null;
  /** Good and bad headlines and filings in the past week. */
  up: number;
  down: number;
  pcr: number | null;
  /** Futures and options contracts open now against yesterday, in percent. */
  oi: number | null;
  /** Net big deals on the latest day, in ₹ crore. */
  deals: number | null;
  /** Too little trading to buy or sell easily. Never a buy. */
  thin: boolean;
  /** Where the price has been heading, from its averages and Supertrend. Null for new listings. */
  direction: Sign | null;
  /** Ran up fast (hot), a short dip in a rising stock (dip), or neither. */
  timing: "hot" | "dip" | null;
  /** Today's price against the average paid today (VWAP): buyers or sellers in charge. */
  today: Sign;
  /** Trading much more than usual for this time of day. */
  busy: boolean;
};
export type RankRow = Readings & {
  symbol: string;
  /** Latest price and the day's change, in percent. */
  price: number;
  changePct: number;
  /** 1 is the strongest buy, the last is the strongest sell. */
  rank: number;
  score: number;
  verdict: Verdict;
  /** Two average days' moves under the price: where to get out if a buy goes wrong. */
  stop: number | null;
};
/** What's the same for every stock. */
export type Check = {
  /** The trading day the prices are from, YYYY-MM-DD. */
  date: string;
  /** When NSE last updated those prices. Null when they're from the day's closing file. */
  priceTime: number | null;
  /** The market's mood, and the score a stock needs to be a buy in it. */
  mood: number | null;
  buyAt: number;
  /** Sources that didn't load, in words. Those readings count as neutral. */
  missing: string[];
};
export type Ranking = Check & { rows: RankRow[] };
export type StockCheck = Check & { row: RankRow; total: number };

export const WEIGHTS = { trend: 30, range: 20, news: 30, options: 10, deals: 10 };
export const SELL_AT = 40;
/** Under this much trading a day, in ₹ crore, a stock is hard to get in and out of. */
export const THIN_CR = 1;
export const HOT_RSI = 70;

/** A fearful market asks more of a buy. */
export const buyAt = (mood: number | null) => (mood !== null && mood < 40 ? 65 : 60);

const sign = (x: number): Sign => (x > 0 ? 1 : x < 0 ? -1 : 0);

/** More open contracts with the price up is new money betting on a rise; with it down, on a fall. */
const buildup = (r: Readings, changePct: number): Sign => (r.oi !== null && r.oi >= 3 && Math.abs(changePct) >= 0.3 ? sign(changePct) : 0);

/**
 * 0 to 100. A reading we don't have counts as neutral (50), so a stock only reaches either end
 * on evidence.
 */
export function rankScore(r: Readings, changePct: number): number {
  const pcr = r.pcr === null ? 50 : scale(r.pcr, 0.3, 0.9);
  const s =
    WEIGHTS.trend * (r.trend === null ? 50 : scale(r.trend, -30, 30)) +
    WEIGHTS.range * (r.range ?? 50) +
    WEIGHTS.news * (50 + (50 * (r.up - r.down)) / (r.up + r.down + 2)) +
    WEIGHTS.options * ((pcr + 50 + 50 * buildup(r, changePct)) / 2) +
    WEIGHTS.deals * (50 + 50 * sign(r.deals ?? 0));
  const score = s / 100;
  return r.thin ? Math.min(score, 55) : score;
}

/** The score picks; a falling price or a fast run-up holds a buy back. */
export function verdictOf(score: number, r: Readings, buy: number): Verdict {
  if (score <= SELL_AT) return "sell";
  return score >= buy && r.direction !== null && r.direction >= 0 && r.timing !== "hot" ? "buy" : "hold";
}

/** The verdict in one or two short sentences. */
export function advice(r: RankRow, buy: number): string {
  if (r.verdict === "buy") return r.timing === "dip" ? "Looks good to buy. It's strong, and a little cheaper after a small dip." : "Looks good to buy. More signs point up than down.";
  if (r.verdict === "sell") return "Better not to buy. If you own it, think about selling.";
  if (r.score >= buy && r.timing === "hot") return "Strong, but it went up too fast. Wait for it to cool down.";
  if (r.score >= buy && r.direction === -1) return "Good signs, but the price is falling. Wait for it to turn up.";
  if (r.thin) return "Very few people trade it, so it could be hard to sell again.";
  if (r.direction === null) return "Too new on the market to judge yet.";
  return "Nothing clear either way. If you own it, keep it. If not, wait.";
}

export type Sentence = { name: string; sign: Sign; text: string };

/** What the options, the open contracts and the big deals say together. */
function bigMoney(r: RankRow): Sign {
  const options = r.pcr === null || Math.abs(r.pcr - 0.6) < 0.2 ? 0 : sign(r.pcr - 0.6);
  return sign(options + 2 * buildup(r, r.changePct) + 2 * sign(r.deals ?? 0));
}

/** Every sign behind the verdict in plain words. Each text fits on one line of a phone. */
export function signs(r: RankRow, mood: number | null): Sentence[] {
  const big = bigMoney(r);
  const trend: Sign = r.trend === null || Math.abs(r.trend) < 5 ? 0 : sign(r.trend);
  const news = sign(r.up - r.down);
  const pick = (s: Sign, up: string, down: string, even: string) => (s > 0 ? up : s < 0 ? down : even);
  return [
    { name: "Past 3 months", sign: trend, text: r.trend === null ? "Too new to compare" : pick(trend, "Did better than most stocks", "Did worse than most stocks", "About the same as most stocks") },
    { name: "Price direction", sign: r.direction ?? 0, text: r.direction === null ? "Too new to tell" : pick(r.direction, "Going up", "Going down", "Going sideways") },
    {
      name: "Is now a good time?",
      sign: r.timing === "hot" ? -1 : r.timing === "dip" ? 1 : 0,
      text: r.timing === "hot" ? "Went up too fast, better to wait" : r.timing === "dip" ? "Small dip in a rising stock" : "Not too high, not too low",
    },
    { name: "Today", sign: r.today, text: pick(r.today, "Buyers are stronger", "Sellers are stronger", "Buyers and sellers are even") + (r.busy ? ", and it's busy" : "") },
    { name: "News this week", sign: news, text: pick(news, "More good news than bad", "More bad news than good", r.up ? "Good and bad news are even" : "Nothing important") },
    { name: "Big investors", sign: big, text: pick(big, "Betting it goes up", "Betting it goes down", "No clear sign") },
    {
      name: "Whole market",
      sign: mood === null ? 0 : mood >= 50 ? 1 : mood < 40 ? -1 : 0,
      text: mood === null ? "Not available right now" : mood >= 50 ? "People are confident" : mood < 40 ? "People are nervous, so be careful" : "People are unsure",
    },
  ];
}

/** Why, in one line for a list: the strongest signs that agree with the verdict. */
export function reasons(r: RankRow, buy: number): string {
  if (r.verdict === "hold") {
    if (r.score >= buy && r.timing === "hot") return "Strong, but went up too fast";
    if (r.score >= buy && r.direction === -1) return "Good signs, but falling";
    return r.thin ? "Few people trade it" : "Mixed signs";
  }
  const buying = r.verdict === "buy";
  const found = new Set(signs(r, null).flatMap((s) => (s.sign === (buying ? 1 : -1) ? [s.name] : [])));
  // Shorter than on the stock's page, so two fit on a phone.
  const say = [
    ["News this week", "Good news", "Bad news"],
    ["Past 3 months", "Beat most stocks", "Behind most stocks"],
    ["Price direction", "Going up", "Going down"],
    ["Big investors", "Big investors like it", "Big investors don't"],
  ];
  const out = say.flatMap(([name, good, bad]) => (found.has(name) ? [buying ? good : bad] : []));
  return out.length ? out.slice(0, 2).join(" · ") : buying ? "Near its year high" : "Near its year low";
}
