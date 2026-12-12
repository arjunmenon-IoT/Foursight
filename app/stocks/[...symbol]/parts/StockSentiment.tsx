"use client";
import { useEffect, useState } from "react";
import { Section } from "@/app/components/ds/Section";
import { StatGrid } from "@/app/components/ds/StatGrid";
import { SkeletonText } from "@/app/components/ds/Skeleton";
import { Headlines, HeadlinesSkeleton, Meter } from "@/app/components/sentiment/parts";
import { getStockMood } from "@/app/lib/api";
import { stockLabel, type StockMood } from "@/app/lib/sentiment/score";
import { price } from "@/app/lib/format";

const sub = "text-sm text-muted-foreground pb-2 border-b border-border";

/** How the news, the company's filings and its options read. Last on the page, since its length varies by stock. */
export function StockSentiment({ symbol }: { symbol: string }) {
  // undefined while loading, null when it couldn't be read.
  const [mood, setMood] = useState<StockMood | null | undefined>(undefined);
  useEffect(() => {
    let live = true;
    getStockMood(symbol)
      .then((m) => live && setMood(m))
      .catch(() => live && setMood(null));
    return () => {
      live = false;
    };
  }, [symbol]);

  if (mood === null) {
    return (
      <Section title="News and options">
        <p className="text-muted-foreground py-4">News and filings for {symbol} aren&apos;t loading right now.</p>
      </Section>
    );
  }
  const o = mood?.options;
  return (
    <Section title="News and options">
      {mood ? (
        <>
          <div className="flex items-baseline justify-between gap-4 text-lg font-semibold">
            <span>{mood.score === null ? "No recent news" : stockLabel(mood.score)}</span>
            <span className="num">{mood.score ?? "–"}</span>
          </div>
          <Meter className="mt-3" label={`${symbol} sentiment`} score={mood.score} />
          <p className="mt-3 text-sm text-muted-foreground">
            {mood.up} good and {mood.down} bad among recent headlines and filings{o ? ", combined with its put-call ratio" : ""}. Read from the words
            used, so it can be wrong. Not advice.
          </p>
        </>
      ) : (
        <div aria-hidden>
          <SkeletonText className="num text-lg font-semibold" bar="w-24" />
          <div className="mt-3 h-1.5 bg-muted" />
          <SkeletonText className="mt-3 text-sm" bar="w-72" />
        </div>
      )}
      {o && (
        <StatGrid
          className="mt-5"
          cols={4}
          items={[
            { label: "Put-call ratio", value: o.pcr.toFixed(2) },
            { label: "Max pain", value: `₹${price(o.maxPain)}` },
            { label: "Most calls at", value: `₹${price(o.callWall)}` },
            { label: "Most puts at", value: `₹${price(o.putWall)}` },
          ]}
        />
      )}
      <div className="mt-6">
        <h3 className={sub}>In the news</h3>
        {!mood ? (
          <HeadlinesSkeleton rows={5} />
        ) : mood.news?.length ? (
          <Headlines items={mood.news} />
        ) : (
          <p className="text-muted-foreground py-4">{mood.news ? "Nothing in the past week." : "Headlines aren't loading right now."}</p>
        )}
      </div>
      {mood && (
        <div className="mt-6">
          <h3 className={sub}>Filed with the NSE</h3>
          {mood.filings?.length ? (
            <Headlines items={mood.filings} />
          ) : (
            <p className="text-muted-foreground py-4">{mood.filings ? "Nothing in the past two weeks." : "Filings aren't loading right now."}</p>
          )}
        </div>
      )}
      {mood && mood.deals.length > 0 && (
        <div className="mt-6">
          <h3 className={sub}>Big deals on {mood.deals[0].date}</h3>
          {mood.deals.map((d) => (
            <p key={d.client} className="flex justify-between gap-4 py-3 text-sm">
              <span className="truncate">{d.client}</span>
              <span className="whitespace-nowrap">
                <span className={d.side === "BUY" ? "text-positive" : "text-negative"}>{d.side === "BUY" ? "Bought" : "Sold"}</span>{" "}
                <span className="num font-semibold">{d.quantity.toLocaleString("en-IN")}</span>
              </span>
            </p>
          ))}
        </div>
      )}
    </Section>
  );
}
