"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { Skeleton } from "@/app/components/ds/Skeleton";
import { getMarketMood } from "@/app/lib/api";
import { marketLabel } from "@/app/lib/sentiment/score";

/** Today's market mood in one line, leading to the full page. Always the same height. */
export function MoodLine() {
  // undefined while loading, null when it couldn't be worked out.
  const [score, setScore] = useState<number | null | undefined>(undefined);
  useEffect(() => {
    getMarketMood()
      .then((m) => setScore(m.score))
      .catch(() => setScore(null));
  }, []);
  return (
    <Link href="/sentiment" className="row-hover row-bleed flex h-12 items-center gap-2">
      <span className="text-muted-foreground">Market mood</span>
      {score === undefined ? (
        <Skeleton className="h-4 w-28" />
      ) : (
        score !== null && (
          <span className="font-semibold">
            <span className="num">{score}</span> · {marketLabel(score)}
          </span>
        )
      )}
      <ArrowUpRight aria-hidden className="ml-auto h-4 w-4 text-muted-foreground" />
    </Link>
  );
}
