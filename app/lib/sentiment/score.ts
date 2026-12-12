/**
 * How Foursight turns market data and headlines into a 0 to 100 mood. Plain sums with no
 * model behind them, so every score can be explained on the page. Shared by the server
 * routes and the pages.
 */

export type Tone = 1 | 0 | -1;
export type Item = { title: string; link: string; source: string; time: number | null; tone: Tone };
export type MoodInput = { id: string; name: string; value: string | null; note: string; score: number | null };
export type Options = {
  symbol: string;
  name: string;
  expiry: string;
  spot: number;
  /** Put open interest divided by call open interest, for the nearest expiry. */
  pcr: number;
  /** The price at which option buyers together would collect the least at expiry. */
  maxPain: number;
  /** Strikes with the most open calls and the most open puts. */
  callWall: number;
  putWall: number;
};
export type Deal = { symbol: string; client: string; side: "BUY" | "SELL"; quantity: number; price: number; date: string };
export type MarketMood = {
  score: number | null;
  inputs: MoodInput[];
  flows: { date: string; fii: number; dii: number } | null;
  options: Options[];
  deals: Deal[];
  /** Null when they couldn't be read, which isn't the same as none. */
  news: Item[] | null;
  asOf: number;
};
export type StockMood = {
  symbol: string;
  score: number | null;
  /** Counted headlines and filings, by tone. */
  up: number;
  down: number;
  /** Null when they couldn't be read, which isn't the same as none. */
  news: Item[] | null;
  filings: Item[] | null;
  options: Options | null;
  deals: Deal[];
  asOf: number;
};

/** Where `v` sits between `low` (0) and `high` (100), kept within them. Pass them swapped to invert. */
export function scale(v: number, low: number, high: number): number {
  if (low === high) return 50;
  return Math.min(100, Math.max(0, ((v - low) / (high - low)) * 100));
}

/** The plain average of the inputs that loaded, or null with fewer than three. */
export function marketScore(inputs: MoodInput[]): number | null {
  const s = inputs.map((i) => i.score).filter((x): x is number => x !== null);
  return s.length < 3 ? null : Math.round(s.reduce((a, b) => a + b, 0) / s.length);
}

export function marketLabel(score: number): string {
  return score < 30 ? "Extreme fear" : score < 50 ? "Fear" : score < 70 ? "Greed" : "Extreme greed";
}

export function stockLabel(score: number): string {
  return score < 40 ? "Negative" : score <= 60 ? "Mixed" : "Positive";
}

/* ─── Headlines ───────────────────────────────────────────────────────── */

// Phrases come first and are taken out of the text before single words are counted, so
// "loss narrows" isn't read as a loss.
const GOOD_PHRASES = /\b(up \d+% from (a |its )?52[- ]week low|wins? appeal|loss(es)? narrows?|narrows? loss(es)?|beats? (estimates?|expectations?|street)|raises? (target|stake|guidance)|target (price )?(raised|hiked)|all[- ]time high|record high|52[- ]week high|order win|wins? (an? )?(order|contract|deal)s?|debt[- ]free|debt (falls?|cut|reduced)|buy rating|rated (a )?(strong )?buy)\b/g;
const BAD_PHRASES = /\b(loss(es)? widens?|downgrades?|downgraded|profit (dips?|falls?|drops?|declines?|slips?|slumps?|down)|misses? (estimates?|expectations?|street)|cuts? (target|stake|guidance|jobs)|target (price )?cut|52[- ]week low|all[- ]time low|record low|sell rating|rated (a )?(strong )?sell|profit booking|show[- ]cause|gains? (erased|wiped)|erases? gains?)\b/g;
const GOOD = /\b(surges?|surged|soars?|soared|jumps?|jumped|rall(y|ies|ied)|gains?|gained|rises?|rose|climbs?|climbed|zooms?|zoomed|upgrades?|upgraded|outperforms?|bullish|profits?|growth|strong|robust|rebounds?|rebounded|approval|approves?|approved|bonus|dividend|buyback|expansion|higher|bags|secures?|secured)\b/g;
const BAD = /\b(falls?|fell|drops?|dropped|slumps?|slumped|plunges?|plunged|tumbles?|tumbled|slips?|slipped|dips?|dipped|sinks?|sank|crash(es|ed)?|declines?|declined|losses|loss|downgrades?|downgraded|underperforms?|bearish|weak|weaker|probe|fraud|penalty|fined|lawsuit|default|defaults|resigns?|resigned|resignation|raids?|selloff|sell-off|lower|warns?|warning|concerns?|fears?|disruption|recall)\b/g;

/** Whether a headline reads as good news (1), bad news (-1) or neither (0), from the words in it. */
export function toneOf(text: string): Tone {
  let t = text.toLowerCase();
  // A question isn't a verdict either way.
  t = t.replace(/should you buy[^?]*\??/g, " ");
  let n = (t.match(GOOD_PHRASES) ?? []).length * 2 - (t.match(BAD_PHRASES) ?? []).length * 2;
  t = t.replace(GOOD_PHRASES, " ").replace(BAD_PHRASES, " ");
  n += (t.match(GOOD) ?? []).length - (t.match(BAD) ?? []).length;
  return n > 0 ? 1 : n < 0 ? -1 : 0;
}

const FILING_GOOD =
  /\b(bagging|bags?|bagged|receiv(es?|ed|ing|al)|receipt|award(s|ed|ing)?|secur(es?|ed|ing)|wins?|won)\b.{0,60}\b(orders?|contracts?|projects?|tenders?|letters? of (award|intent|acceptance))\b|usfda.{0,60}\bapproval|\bapproval\b.{0,60}(usfda|food and drug)|\bbuy-?back\b|\bbonus (issue|shares?)\b|\bbonus at the ratio\b|credit rating.{0,80}\bupgrad|\bupgrad\w+.{0,40}\brating/;
const FILING_BAD =
  /\bresign\w*.{0,60}\b(auditors?|managing director|chief (executive|financial) officer|ceo|cfo)\b|\b(penalty|fraud|default(s|ed)? (in|on)|show[- ]cause|insolvency|search and seizure|warning letter|import alert|fire (incident|at)|suspension of (operations|production)|strike|lock-?out)\b|credit rating.{0,80}\bdowngrad|\bdowngrad\w+.{0,40}\brating/;

/**
 * The same for a company's filing. Filings are mostly set wording ("approved", "resignation of
 * director"), so only events that matter to shareholders count.
 */
export function filingTone(text: string): Tone {
  const t = text.toLowerCase();
  if (/no (penalty|default|fraud)|compliance certificate|\bnil\b/.test(t)) return 0;
  if (FILING_BAD.test(t)) return -1;
  // An order from a tax office or a court isn't a customer's order.
  const official = /commissioner|\bgst\b|\btax\b|customs|excise|tribunal|\bcourt\b|nclat?\b|compliance certificate/.test(t);
  return FILING_GOOD.test(t) && !official ? 1 : 0;
}

/**
 * A stock's score: 50 when good and bad news balance, moving towards 0 or 100 as one side
 * outweighs the other. The 4 in the sum keeps one or two headlines from deciding it. For a
 * stock with options, the put-call ratio counts for 40%. Null with no headlines to read.
 */
export function stockScore(items: Item[], pcr: number | null): number | null {
  if (!items.length) return null;
  const up = items.filter((i) => i.tone > 0).length;
  const down = items.filter((i) => i.tone < 0).length;
  const news = 50 + (50 * (up - down)) / (up + down + 4);
  // Single stocks run lower ratios than the Nifty: about 0.3 to 0.9.
  return Math.round(pcr === null ? news : news * 0.6 + scale(pcr, 0.3, 0.9) * 0.4);
}
