"use client";
import { useCallback } from "react";
import Link from "next/link";
import { Check as Tick, Minus, X } from "lucide-react";
import { Button } from "@/app/components/ds/Button";
import { Section } from "@/app/components/ds/Section";
import { SkeletonText } from "@/app/components/ds/Skeleton";
import { getVerdict } from "@/app/lib/api";
import { price } from "@/app/lib/format";
import { marketOpen } from "@/app/lib/market-hours";
import { advice, signs, type Check, type Verdict } from "@/app/lib/sentiment/rank-score";
import { useEveryMinute } from "@/app/lib/sentiment/use-minute";
import { cn } from "@/app/lib/utils";

export const VERDICTS: Record<Verdict, { label: string; cls: string }> = {
  buy: { label: "Buy", cls: "text-positive" },
  hold: { label: "Hold", cls: "text-muted-foreground" },
  sell: { label: "Sell", cls: "text-negative" },
};

const clock = (t: number) => new Date(t).toLocaleTimeString("en-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" });
const dayOf = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" });
const today = () => new Date(Date.now() + 330 * 60_000).toISOString().slice(0, 10);

/** How fresh the verdict is, in one line. */
export function checked(c: Check, at: number, late: boolean): string {
  if (!marketOpen()) return `The market is closed. This uses prices from ${dayOf(c.date)}.`;
  if (late) return `Couldn't check just now. Last checked at ${clock(at)}.`;
  if (c.date !== today() || !c.priceTime) return `Live prices aren't loading. This uses prices from ${dayOf(c.date)}.`;
  return `Prices from ${clock(c.priceTime)}. Checked again every minute.`;
}

const MARKS = {
  1: { icon: Tick, cls: "text-positive", label: "Good sign" },
  0: { icon: Minus, cls: "text-muted-foreground", label: "Neutral" },
  [-1]: { icon: X, cls: "text-negative", label: "Bad sign" },
} as const;

const SIGNS = 7;
const rowBox = "flex items-center gap-3 h-14 md:h-11";
const rowText = "min-w-0 flex-1 md:flex md:items-center md:justify-between md:gap-4";

/** Buy, hold or sell for one stock, with every reason in plain words. Every state is the same height. */
export function VerdictCard({ symbol }: { symbol: string }) {
  const load = useCallback(() => getVerdict(symbol), [symbol]);
  const { data, at, late, failed, retry } = useEveryMinute(load);

  if (failed) {
    return (
      <Section title="Buy or sell?">
        <p className="text-muted-foreground">We can&apos;t rate {symbol} right now.</p>
        <Button variant="secondary" size="sm" className="mt-4" onClick={retry}>
          Try again
        </Button>
      </Section>
    );
  }
  const row = data?.row;
  const list = row ? signs(row, data.mood) : null;
  const count = (s: number) => list?.filter((x) => x.sign === s).length ?? 0;
  return (
    <Section title="Buy or sell?">
      {row && list ? (
        <>
          <div className="flex items-baseline justify-between gap-4">
            <span className={cn("font-display text-3xl font-semibold", VERDICTS[row.verdict].cls)}>{VERDICTS[row.verdict].label}</span>
            <span className="text-sm text-muted-foreground">
              {count(1)} good, {count(-1)} bad
            </span>
          </div>
          <p className="mt-1 min-h-12 md:min-h-6">{advice(row, data.buyAt)}</p>
        </>
      ) : (
        <div aria-hidden>
          <SkeletonText className="font-display text-3xl font-semibold" bar="w-20" />
          <SkeletonText className="mt-1 min-h-12 md:min-h-6" bar="w-64" />
        </div>
      )}

      <ul className="mt-4 divide-y divide-border border-y border-border">
        {list
          ? list.map((s) => {
              const m = MARKS[s.sign];
              return (
                <li key={s.name} className={rowBox}>
                  <m.icon aria-label={m.label} className={cn("h-5 w-5 shrink-0", m.cls)} />
                  <span className={rowText}>
                    <span className="block text-sm text-muted-foreground">{s.name}</span>
                    <span className="block truncate font-medium">{s.text}</span>
                  </span>
                </li>
              );
            })
          : Array.from({ length: SIGNS }, (_, i) => (
              <li key={i} aria-hidden className={rowBox}>
                <span className="h-5 w-5 shrink-0 animate-pulse rounded-full bg-muted" />
                <span className={rowText}>
                  <SkeletonText className="text-sm" bar="w-24" />
                  <SkeletonText className="font-medium" bar="w-44" />
                </span>
              </li>
            ))}
      </ul>

      {row && at ? (
        <>
          <p className="mt-4 min-h-10 text-sm">
            {row.verdict === "buy" && row.stop ? (
              <>
                If you buy and it falls to <span className="num font-semibold">₹{price(row.stop)}</span>, think about selling so you don&apos;t lose more.
              </>
            ) : (
              <>
                Number {row.rank.toLocaleString("en-IN")} of {data.total.toLocaleString("en-IN")} in our{" "}
                <Link href="/rankings" className="underline underline-offset-4">
                  stock rankings
                </Link>
                , where 1 is the best to buy.
              </>
            )}
          </p>
          <p className="mt-2 min-h-10 text-sm text-muted-foreground">{checked(data, at, late)} It can be wrong. For practice, not investment advice.</p>
        </>
      ) : (
        <div aria-hidden>
          <SkeletonText className="mt-4 min-h-10 text-sm" bar="w-64" />
          <SkeletonText className="mt-2 min-h-10 text-sm" bar="w-72" />
        </div>
      )}
    </Section>
  );
}
