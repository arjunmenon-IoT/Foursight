/** Which listed company a headline is about, checked against every company at once. Server only. */
import { symbols } from "@/app/components/symbols";
import { titleCase } from "../text";

/** Everyday short names the company list doesn't have. */
const SHORT: Record<string, string> = { ril: "RELIANCE", sbi: "SBIN", "l&t": "LT", hul: "HINDUNILVR", airtel: "BHARTIARTL", "power grid": "POWERGRID", "m&m": "M&M" };
/** Opening words that are also ordinary phrases in a market headline. */
const PLAIN = /^(the|new|india|indian|national|global|united|general|first|best|all|top|state|bank|stock|one|future|asian|universal|standard|capital|international|central|south|north|east|west|real|digital|smart|gold|silver|power|hi|jet|my) /;
/** Firms whose opinions on other stocks make headlines. They count only when it's their own shares. */
const BROKERS = /\b(motilal oswal|icici securities|kotak|jm financial|nuvama|anand rathi|angel one|geojit|iifl|emkay|axis|hdfc|icici|sbi|choice|prabhudas|yes|edelweiss|groww|5paisa|monarch|arihant|dam capital)\b/i;

/** Words that are a listed company's name or symbol but nearly always mean something else. */
const NOT_NAMES = /^(nse|bse|mcx|india|indian|gold|silver|block|target|focus|these|this|tech|bank|energy|power|metal|auto|pharma|cement|sugar|steel|realty|defence|railway|it|psu|global|smallcap|midcap|penny|multibagger|jewellery|fintech|ipo|us|ai)$/;
const COMPANY_NEXT = /^(shares?|stock|bags?|wins?|secures?|q[1-4](fy\d+)?|net|posts|reports|gets|receives)$/;

const words = (s: string): string[] => s.replace(/[’']s\b/g, "").match(/[A-Za-z0-9&.-]*[A-Za-z0-9]/g) ?? [];

/**
 * A reader for headlines. Names of two words or more count for any company. A single word
 * ("Titan", "INFY") counts for the big companies in `large`, where it is nearly always meant,
 * and for the rest when the next word says it's a company ("Trident shares", "RailTel bags").
 */
export function mentionFinder(large: Set<string>): (title: string) => string | null {
  const names = new Map<string, string | null>();
  // null marks a name that two companies share.
  const add = (k: string, sym: string) => names.set(k, names.has(k) && names.get(k) !== sym ? null : sym);
  const openings = new Map<string, Set<string>>();
  const single = new Map<string, string>();
  for (const s of symbols as any[]) {
    const w = words(titleCase(String(s["Company Name"] ?? "")).toLowerCase());
    if (w.length > 1) add(w.join(" "), s.Scrip);
    else if (w.length && large.has(s.Scrip) && !NOT_NAMES.test(w[0])) add(w[0], s.Scrip);
    for (const k of [w.length === 1 ? w[0] : "", String(s.Scrip).toLowerCase()]) if (k.length > 2 && !NOT_NAMES.test(k)) single.set(k, s.Scrip);
    if (w.length > 2) {
      const k = w.slice(0, 2).join(" ");
      openings.set(k, (openings.get(k) ?? new Set()).add(s.Scrip));
    }
  }
  // "Adani Ports" for Adani Ports and Special Economic Zone, when only one company starts so.
  for (const [k, of] of openings) if (of.size === 1 && !names.has(k) && !PLAIN.test(k + " ")) of.forEach((sym) => names.set(k, sym));
  for (const [k, sym] of Object.entries(SHORT)) names.set(k, sym);

  return (title) => {
    const raw = words(title);
    const low = raw.map((w) => w.toLowerCase());
    const found = new Set<string>();
    for (let i = 0; i < low.length; i++) {
      for (let n = Math.min(7, low.length - i); n > 0; n--) {
        const name = low.slice(i, i + n).join(" ");
        const next = low[i + n] ?? "";
        const alone = n > 1 ? undefined : large.has(raw[i]) && !NOT_NAMES.test(name) ? raw[i] : COMPANY_NEXT.test(next) ? single.get(name) : undefined;
        const sym = names.get(name) ?? alone;
        if (!sym || !/^[A-Z0-9]/.test(raw[i])) continue;
        if (!BROKERS.test(name) || /^(shares?|stock)$/.test(next)) found.add(sym);
        i += n - 1;
        break;
      }
    }
    // With several companies in one headline, there's no telling whose news it is.
    return found.size === 1 ? [...found][0] : null;
  };
}
