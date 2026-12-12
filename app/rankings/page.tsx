"use client";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Search } from "lucide-react";
import { Button, buttonClass } from "@/app/components/ds/Button";
import { Change } from "@/app/components/ds/Change";
import { LoadError } from "@/app/components/ds/LoadError";
import { Page, PageTitle, Section } from "@/app/components/ds/Section";
import { Segmented } from "@/app/components/ds/Segmented";
import { RowSkeleton, SkeletonText } from "@/app/components/ds/Skeleton";
import { StockRow } from "@/app/components/ds/StockRow";
import { Meter } from "@/app/components/sentiment/parts";
import { getRanking } from "@/app/lib/api";
import { price } from "@/app/lib/format";
import { companyName } from "@/app/lib/names";
import { marketLabel } from "@/app/lib/sentiment/score";
import { reasons, WEIGHTS, type Ranking, type RankRow, type Verdict } from "@/app/lib/sentiment/rank-score";
import { titleCase } from "@/app/lib/text";
import { cn } from "@/app/lib/utils";

const ROWS = 50;

const VERDICTS: Record<Verdict, { label: string; cls: string }> = {
  buy: { label: "Buy", cls: "text-positive" },
  hold: { label: "Hold", cls: "text-muted-foreground" },
  avoid: { label: "Avoid", cls: "text-negative" },
};

const MADE_OF: [string, number, string][] = [
  ["Three-month trend", WEIGHTS.trend, "Its return against the typical stock's"],
  ["News and filings", WEIGHTS.news, "Good against bad in the past week, from the words used"],
  ["Place in its year's range", WEIGHTS.range, "Near its high counts for it, near its low against"],
  ["Options", WEIGHTS.options, "Puts for each call, for the larger stocks that have them"],
  ["Big deals", WEIGHTS.deals, "Whether large investors bought or sold on the latest day"],
];

const day = (d: string) => new Date(d + "T00:00:00Z").toLocaleDateString("en-IN", { day: "numeric", month: "long", timeZone: "UTC" });
const many = (n: number) => n.toLocaleString("en-IN");

function Row({ row, place }: { row: RankRow; place: number }) {
  const v = VERDICTS[row.verdict];
  const why = reasons(row).slice(0, 2).join(" · ");
  return (
    <div className="row-bleed row-hover flex items-center gap-2">
      <span className="num w-9 shrink-0 text-sm text-muted-foreground">{place}</span>
      <StockRow
        plain
        className="flex-1 min-w-0"
        symbol={row.symbol}
        sub={
          <>
            <span className="lg:hidden">{why}</span>
            <span className="hidden lg:inline">{titleCase(companyName(row.symbol))}</span>
          </>
        }
        right={
          <>
            <div className="lg:hidden shrink-0 text-right">
              <div className={cn("font-semibold", v.cls)}>{v.label}</div>
              <div className="num text-sm text-muted-foreground">{row.score}</div>
            </div>
            <div className="hidden lg:grid shrink-0 grid-cols-[320px_150px_56px_110px] items-center gap-6">
              <span className="truncate text-sm text-muted-foreground" title={reasons(row).join(" · ")}>
                {why}
              </span>
              <span className="flex items-center gap-3">
                <Meter className="flex-1" label={`${row.symbol} score`} score={row.score} />
                <span className="num w-7 text-right font-semibold">{row.score}</span>
              </span>
              <span className={cn("font-semibold", v.cls)}>{v.label}</span>
              <span className="text-right">
                <span className="num block font-semibold">₹{price(row.price)}</span>
                <Change change={row.changePct} changePct={row.changePct} mode="pct" className="block text-sm" />
              </span>
            </div>
          </>
        }
      />
    </div>
  );
}

export default function RankingsPage() {
  const [data, setData] = useState<Ranking | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [view, setView] = useState<"all" | Verdict>("all");
  const [large, setLarge] = useState(false);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(ROWS);
  useEffect(() => {
    setFailed(false);
    getRanking()
      .then(setData)
      .catch(() => setFailed(true));
  }, [attempt]);
  // A new list starts from its top again.
  const list = `${view} ${large} ${query}`;
  const [was, setWas] = useState(list);
  if (was !== list) {
    setWas(list);
    setShown(ROWS);
  }

  const words = useDeferredValue(query).trim().toLowerCase();
  const rows = useMemo(() => {
    const out = (data?.rows ?? []).filter(
      (r) =>
        (view === "all" || r.verdict === view) &&
        // Only the larger stocks have options.
        (!large || r.pcr !== null) &&
        (!words || r.symbol.toLowerCase().startsWith(words) || companyName(r.symbol).toLowerCase().includes(words)),
    );
    // The strongest avoid first.
    return view === "avoid" ? out.reverse() : out;
  }, [data, view, large, words]);
  const total = data?.rows.length ?? 0;
  const counts = useMemo(() => {
    const n = { buy: 0, hold: 0, avoid: 0 };
    for (const r of data?.rows ?? []) n[r.verdict]++;
    return n;
  }, [data]);

  return (
    <Page>
      <PageTitle sub="Every NSE stock, from the strongest buy to the strongest avoid. A rule works it out, so it can be wrong. Use it to practise, not as investment advice.">
        Stock rankings
      </PageTitle>

      {failed && !data ? (
        <LoadError what="the rankings" onRetry={() => setAttempt((n) => n + 1)} />
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-4 md:max-w-xl">
            {(["buy", "hold", "avoid"] as const).map((k) => (
              <div key={k}>
                <dt className={cn("text-sm font-semibold", VERDICTS[k].cls)}>{VERDICTS[k].label}</dt>
                <dd>{data ? <span className="num block text-2xl font-semibold">{many(counts[k])}</span> : <SkeletonText className="num text-2xl font-semibold" bar="w-16" />}</dd>
              </div>
            ))}
          </dl>
          {data ? (
            <p className="mt-3 h-10 text-sm text-muted-foreground line-clamp-2">
              Prices at the close on {day(data.date)}.{" "}
              {data.mood !== null && (
                <>
                  <Link href="/sentiment" className="text-foreground underline underline-offset-4">
                    Market mood
                  </Link>{" "}
                  is {data.mood}, {marketLabel(data.mood).toLowerCase()}, so a buy needs {data.buyAt} or more.
                </>
              )}
            </p>
          ) : (
            <SkeletonText className="mt-3 h-10 text-sm" bar="w-72" />
          )}

          <div className="mt-8 flex flex-col gap-4 md:flex-row md:items-center">
            <Segmented
              label="Show"
              value={view}
              onChange={setView}
              options={[
                { value: "all", label: "All" },
                { value: "buy", label: "Buy" },
                { value: "hold", label: "Hold" },
                { value: "avoid", label: "Avoid" },
              ]}
            />
            <div className="flex items-center gap-3 md:ml-auto">
              <label className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-full bg-muted px-4 focus-within:ring-2 focus-within:ring-ring md:w-64">
                <Search aria-hidden className="h-4 w-4 shrink-0 text-muted-foreground" />
                <input
                  type="search"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Find a stock"
                  aria-label="Find a stock in the rankings"
                  className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
                />
              </label>
              <button
                type="button"
                aria-pressed={large}
                onClick={() => setLarge(!large)}
                className={buttonClass("secondary", "sm", cn("h-10 shrink-0", large && "bg-brand/10 text-brand hover:bg-brand/20"))}
              >
                Large only
              </button>
            </div>
          </div>

          <div className="mt-4">
            {!data ? (
              <RowSkeleton rows={12} />
            ) : rows.length ? (
              <>
                {rows.slice(0, shown).map((r) => (
                  <Row key={r.symbol} row={r} place={view === "avoid" ? total - r.rank + 1 : r.rank} />
                ))}
                {rows.length > shown && (
                  <div className="mt-6 text-center">
                    <Button variant="secondary" onClick={() => setShown((n) => n + ROWS)}>
                      Show {Math.min(ROWS, rows.length - shown)} more
                    </Button>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {many(shown)} of {many(rows.length)}
                    </p>
                  </div>
                )}
              </>
            ) : (
              <p className="py-4 text-muted-foreground">No stocks match.</p>
            )}
          </div>

          {data && (
            <Section title="How the score works" className="mt-14 max-w-2xl">
              <ul className="divide-y divide-border">
                {MADE_OF.map(([name, weight, note]) => (
                  <li key={name} className="flex items-baseline justify-between gap-4 py-3">
                    <span>
                      <span className="block font-medium">{name}</span>
                      <span className="block text-sm text-muted-foreground">{note}</span>
                    </span>
                    <span className="num shrink-0 font-semibold">{weight}%</span>
                  </li>
                ))}
              </ul>
              <p className="mt-4 text-sm text-muted-foreground">
                A reading we don&apos;t have counts as neutral. 40 or less is an avoid. Stocks with under ₹1 crore of trading a day are never a buy, since
                they&apos;re hard to sell again. It doesn&apos;t look at a company&apos;s profits, debt or price against earnings.
              </p>
              {data.missing.length > 0 && <p className="mt-3 text-sm text-muted-foreground">Not loaded this time, so counted as neutral: {data.missing.join(", ")}.</p>}
            </Section>
          )}
        </>
      )}
    </Page>
  );
}
