"use client";
import { useDeferredValue, useMemo, useState } from "react";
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
import { checked, VERDICTS } from "@/app/components/sentiment/verdict";
import { getRanking } from "@/app/lib/api";
import { price } from "@/app/lib/format";
import { companyName } from "@/app/lib/names";
import { marketLabel } from "@/app/lib/sentiment/score";
import { reasons, SELL_AT, WEIGHTS, type RankRow, type Verdict } from "@/app/lib/sentiment/rank-score";
import { useEveryMinute } from "@/app/lib/sentiment/use-minute";
import { titleCase } from "@/app/lib/text";
import { cn } from "@/app/lib/utils";

const ROWS = 50;

const MADE_OF: [string, number, string][] = [
  ["Past 3 months", WEIGHTS.trend, "Did it do better or worse than most stocks?"],
  ["News", WEIGHTS.news, "Is this week's news about it good or bad?"],
  ["Past year", WEIGHTS.range, "Is the price near its highest or its lowest?"],
  ["Big traders", WEIGHTS.options, "Are futures and options traders betting it goes up or down?"],
  ["Big deals", WEIGHTS.deals, "Did large investors just buy or sell a lot of it?"],
];

const many = (n: number) => n.toLocaleString("en-IN");

function Row({ row, place, buyAt }: { row: RankRow; place: number; buyAt: number }) {
  const v = VERDICTS[row.verdict];
  const why = reasons(row, buyAt);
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
              <span className="truncate text-sm text-muted-foreground" title={why}>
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
  const { data, at, late, failed, retry } = useEveryMinute(getRanking);
  const [view, setView] = useState<"all" | Verdict>("all");
  const [large, setLarge] = useState(false);
  const [query, setQuery] = useState("");
  const [shown, setShown] = useState(ROWS);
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
    // The strongest sell first.
    return view === "sell" ? out.reverse() : out;
  }, [data, view, large, words]);
  const total = data?.rows.length ?? 0;
  const counts = useMemo(() => {
    const n = { buy: 0, hold: 0, sell: 0 };
    for (const r of data?.rows ?? []) n[r.verdict]++;
    return n;
  }, [data]);

  return (
    <Page>
      <PageTitle sub="Every NSE stock, from the best to buy to the first to sell. It can be wrong, so use it to practise, not as investment advice.">
        Stock rankings
      </PageTitle>

      {failed ? (
        <LoadError what="the rankings" onRetry={retry} />
      ) : (
        <>
          <dl className="grid grid-cols-3 gap-4 md:max-w-xl">
            {(["buy", "hold", "sell"] as const).map((k) => (
              <div key={k}>
                <dt className={cn("text-sm font-semibold", VERDICTS[k].cls)}>{VERDICTS[k].label}</dt>
                <dd>{data ? <span className="num block text-2xl font-semibold">{many(counts[k])}</span> : <SkeletonText className="num text-2xl font-semibold" bar="w-16" />}</dd>
              </div>
            ))}
          </dl>
          {data && at ? (
            <p className="mt-3 h-10 text-sm text-muted-foreground line-clamp-2">
              {checked(data, at, late)}{" "}
              {data.mood !== null && (
                <>
                  <Link href="/sentiment" className="text-foreground underline underline-offset-4">
                    Market mood
                  </Link>{" "}
                  is {data.mood}, {marketLabel(data.mood).toLowerCase()}.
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
                { value: "sell", label: "Sell" },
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
                  <Row key={r.symbol} row={r} buyAt={data.buyAt} place={view === "sell" ? total - r.rank + 1 : r.rank} />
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
            <Section title="How we decide" className="mt-14 max-w-2xl">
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
              <div className="mt-4 space-y-3 text-sm text-muted-foreground">
                <p>
                  Together these make a score out of 100. {data.buyAt} or more can be a buy, and {SELL_AT} or less is a sell. When the whole market is
                  nervous, a buy needs a higher score.
                </p>
                <p>
                  Then we look at the price chart. If the price is falling, or went up too fast, we say hold and wait, even with a high score. Stocks that few
                  people trade are never a buy, because they&apos;re hard to sell again.
                </p>
                <p>Prices are checked every minute while the market is open, and news every 10 minutes. We don&apos;t look at a company&apos;s profits or debt.</p>
              </div>
              {data.missing.length > 0 && <p className="mt-3 text-sm text-muted-foreground">Not loaded this time, so counted as neutral: {data.missing.join(", ")}.</p>}
            </Section>
          )}
        </>
      )}
    </Page>
  );
}
