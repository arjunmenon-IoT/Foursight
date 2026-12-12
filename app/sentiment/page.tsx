"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Page, PageTitle, Section } from "@/app/components/ds/Section";
import { StatGrid } from "@/app/components/ds/StatGrid";
import { LoadError } from "@/app/components/ds/LoadError";
import { SkeletonText } from "@/app/components/ds/Skeleton";
import { Headlines, HeadlinesSkeleton, Meter } from "@/app/components/sentiment/parts";
import { getMarketMood } from "@/app/lib/api";
import { marketLabel, type Deal, type MarketMood } from "@/app/lib/sentiment/score";
import { cn } from "@/app/lib/utils";

// How many rows the page holds space for while loading.
const INPUTS = 6;
const NEWS = 8;

const points = (n: number) => n.toLocaleString("en-IN", { maximumFractionDigits: 0 });
const crore = (n: number) => `${n >= 0 ? "+" : "−"}₹${points(Math.abs(n))} Cr`;
const tone = (n: number) => (n >= 0 ? "text-positive" : "text-negative");

/** How wide each band is, matching marketLabel(). */
const BANDS = [
  { label: "Extreme fear", width: 30 },
  { label: "Fear", width: 20 },
  { label: "Greed", width: 20 },
  { label: "Extreme greed", width: 30 },
];

/** Places with their own readings. We link to them and don't copy their numbers. */
const ELSEWHERE: [string, string, string][] = [
  ["Tickertape Market Mood Index", "https://www.tickertape.in/market-mood-index", "Another fear and greed gauge"],
  ["NSE option chain", "https://www.nseindia.com/option-chain", "Every strike, live"],
  ["Trendlyne", "https://trendlyne.com", "Analyst targets and shareholding"],
  ["AMFI monthly data", "https://www.amfiindia.com", "Mutual fund and SIP flows"],
];

export default function SentimentPage() {
  const [mood, setMood] = useState<MarketMood | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    setFailed(false);
    getMarketMood()
      .then(setMood)
      .catch(() => setFailed(true));
  }, [attempt]);

  if (failed && !mood) {
    return (
      <Page>
        <PageTitle>Market mood</PageTitle>
        <LoadError what="the market mood" onRetry={() => setAttempt((n) => n + 1)} />
      </Page>
    );
  }

  return (
    <Page>
      <PageTitle>Market mood</PageTitle>
      <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_340px] gap-x-16 gap-y-14">
        <div className="min-w-0 space-y-14">
          <div>
            {mood ? (
              <div className="flex items-baseline gap-3">
                <span className="num big-num">{mood.score ?? "–"}</span>
                <span className="font-display text-xl font-semibold">{mood.score === null ? "Not enough data right now" : marketLabel(mood.score)}</span>
              </div>
            ) : (
              <div className="flex items-baseline gap-3">
                <SkeletonText className="num big-num" bar="w-20" />
                <SkeletonText className="font-display text-xl font-semibold" bar="w-24" />
              </div>
            )}
            <Meter className="mt-5" label="Market mood" score={mood?.score ?? null} />
            <div aria-hidden className="mt-2.5 flex text-xs text-muted-foreground">
              {BANDS.map((b, i) => (
                <span key={b.label} style={{ width: `${b.width}%` }} className={cn("leading-4", i > 0 && "border-l border-border pl-1.5")}>
                  {b.label}
                </span>
              ))}
            </div>
            <p className="mt-5 text-sm text-muted-foreground">
              0 is extreme fear and 100 is extreme greed. This is Foursight&apos;s own score, the plain average of the readings below. It describes
              today and doesn&apos;t predict tomorrow.
            </p>
          </div>

          <Link href="/rankings" className="row-hover row-bleed flex h-12 items-center gap-2">
            <span className="text-muted-foreground">Stock rankings</span>
            <span className="font-semibold">What to buy and avoid</span>
            <ArrowUpRight aria-hidden className="ml-auto h-4 w-4 text-muted-foreground" />
          </Link>

          <Section title="What goes into it">
            <div className="divide-y divide-border">
              {mood
                ? mood.inputs.map((i) => (
                    <div key={i.id} className="py-3.5">
                      <div className="flex items-baseline justify-between gap-4">
                        <span className="font-semibold">{i.name}</span>
                        <span className="num font-semibold">{i.value ?? "Not available"}</span>
                      </div>
                      <p className="text-sm text-muted-foreground truncate">{i.note}</p>
                      <div className="mt-2.5 flex items-center gap-4">
                        <Meter className="flex-1" label={i.name} score={i.score} />
                        <span className="num w-8 text-right text-sm text-muted-foreground">{i.score ?? "–"}</span>
                      </div>
                    </div>
                  ))
                : Array.from({ length: INPUTS }, (_, i) => (
                    <div key={i} aria-hidden className="py-3.5">
                      <SkeletonText className="num font-semibold" bar="w-32" />
                      <SkeletonText className="text-sm" bar="w-52" />
                      <div className="mt-2.5 flex items-center gap-4">
                        <div className="h-1.5 flex-1 bg-muted" />
                        <SkeletonText className="num w-8 text-sm" bar="w-6" />
                      </div>
                    </div>
                  ))}
            </div>
          </Section>

          <Section title="Headlines">
            {!mood ? (
              <HeadlinesSkeleton rows={NEWS} />
            ) : mood.news?.length ? (
              <Headlines items={mood.news} />
            ) : (
              <p className="text-muted-foreground py-4">{mood.news ? "No headlines right now." : "Headlines aren't loading right now."}</p>
            )}
            <p className="mt-4 text-sm text-muted-foreground">
              Good, bad or neutral comes from the words in each headline, so it can misread one. Headlines don&apos;t change the score.
            </p>
          </Section>
        </div>

        <aside className="min-w-0 space-y-12">
          <Section title="Who's buying">
            <StatGrid
              cols={2}
              items={[
                { label: "Foreign (FII)", value: mood?.flows ? <span className={tone(mood.flows.fii)}>{crore(mood.flows.fii)}</span> : "–" },
                { label: "Domestic (DII)", value: mood?.flows ? <span className={tone(mood.flows.dii)}>{crore(mood.flows.dii)}</span> : "–" },
              ]}
            />
            <p className="mt-3 text-sm text-muted-foreground">Net buying in shares{mood?.flows ? `, ${mood.flows.date}` : ", latest day"}</p>
          </Section>

          {(["Nifty 50", "Bank Nifty"] as const).map((name) => {
            const o = mood?.options.find((x) => x.name === name);
            return (
              <Section key={name} title={`${name} options`}>
                <StatGrid
                  cols={2}
                  items={[
                    { label: "Put-call ratio", value: o ? o.pcr.toFixed(2) : "–" },
                    { label: "Max pain", value: o ? points(o.maxPain) : "–" },
                    { label: "Most calls at", value: o ? points(o.callWall) : "–" },
                    { label: "Most puts at", value: o ? points(o.putWall) : "–" },
                  ]}
                />
                <p className="mt-3 text-sm text-muted-foreground">Open contracts{o ? `, expiring ${o.expiry}` : ", nearest expiry"}</p>
              </Section>
            );
          })}

          <Section title="Elsewhere">
            <ul className="divide-y divide-border">
              {ELSEWHERE.map(([title, href, sub]) => (
                <li key={href} className="py-3">
                  <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium hover:underline underline-offset-4">
                    {title}
                  </a>
                  <p className="text-sm text-muted-foreground">{sub}</p>
                </li>
              ))}
            </ul>
          </Section>

          {/* Last, since how many there are changes by the day. */}
          {mood && mood.deals.length > 0 && (
            <Section title="Big deals">
              <Deals deals={mood.deals} />
            </Section>
          )}
        </aside>
      </div>
    </Page>
  );
}

function Deals({ deals }: { deals: Deal[] }) {
  return (
    <>
      <div className="divide-y divide-border">
        {deals.map((d) => (
          <div key={d.symbol + d.client} className="py-3">
            <div className="flex items-baseline justify-between gap-4">
              <Link href={`/stocks/${encodeURIComponent(d.symbol)}`} className="font-semibold hover:underline underline-offset-4">
                {d.symbol}
              </Link>
              <span className="text-sm whitespace-nowrap">
                <span className={d.side === "BUY" ? "text-positive" : "text-negative"}>{d.side === "BUY" ? "Bought" : "Sold"}</span>{" "}
                <span className="num font-semibold">₹{points((d.quantity * d.price) / 1e7)} Cr</span>
              </span>
            </div>
            <p className="text-sm text-muted-foreground truncate">{d.client}</p>
          </div>
        ))}
      </div>
      <p className="mt-3 text-sm text-muted-foreground">Net of same-day trades, {deals[0].date}</p>
    </>
  );
}
