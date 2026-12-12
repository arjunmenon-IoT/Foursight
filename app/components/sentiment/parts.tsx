"use client";
import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { SkeletonText } from "@/app/components/ds/Skeleton";
import type { Item } from "@/app/lib/sentiment/score";
import { cn } from "@/app/lib/utils";

/** A 0 to 100 score on a line, drawn like the day's range on a stock page. Empty while `score` is null. */
export function Meter({ score, label, className }: { score: number | null; label: string; className?: string }) {
  return (
    <div
      role="img"
      aria-label={score === null ? `${label}: no score` : `${label}: ${score} out of 100`}
      className={cn("relative h-1.5 bg-muted", className)}
    >
      {score !== null && (
        <>
          <div className="absolute inset-y-0 left-0 bg-brand/40" style={{ width: `${score}%` }} />
          <span className="absolute -top-1 -bottom-1 w-0.5 -translate-x-1/2 bg-brand" style={{ left: `${score}%` }} />
        </>
      )}
    </div>
  );
}

const TONES = {
  1: { label: "Good", icon: ArrowUpRight, cls: "text-positive" },
  0: { label: "Neutral", icon: Minus, cls: "text-muted-foreground" },
  [-1]: { label: "Bad", icon: ArrowDownRight, cls: "text-negative" },
} as const;

const when = (t: number) => new Date(t).toLocaleString("en-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" });

/** Headlines or filings with how each one was read. Every row is the same height. */
export function Headlines({ items }: { items: Item[] }) {
  return (
    <div className="divide-y divide-border">
      {items.map((i) => {
        const t = TONES[i.tone];
        return (
          <a key={i.link} href={i.link} target="_blank" rel="noopener noreferrer" className="group block py-3">
            <span className="block h-12">
              <span className="leading-6 line-clamp-2 font-medium group-hover:underline underline-offset-4">{i.title}</span>
            </span>
            <span className="mt-1 flex items-center gap-2 text-sm text-muted-foreground">
              <span className={cn("inline-flex items-center gap-1 shrink-0", t.cls)}>
                <t.icon aria-hidden className="h-3.5 w-3.5" />
                {t.label}
              </span>
              <span className="truncate">
                {i.source}
                {i.time ? ` · ${when(i.time)}` : ""}
              </span>
            </span>
          </a>
        );
      })}
    </div>
  );
}

export function HeadlinesSkeleton({ rows }: { rows: number }) {
  return (
    <div aria-hidden className="divide-y divide-border">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i} className="py-3">
          <SkeletonText className="h-12 leading-6 font-medium" bar="w-72" />
          <SkeletonText className="mt-1 text-sm" bar="w-32" />
        </div>
      ))}
    </div>
  );
}
