import { User } from "lucide-react";
import { cn } from "@/app/lib/utils";
import { initials } from "@/app/lib/profile";

/**
 * The person's initials on a brand-tinted circle, or a plain icon when they haven't given a
 * name. Always exactly `size` pixels.
 */
export function UserAvatar({ name, size = 36, className }: { name: string; size?: number; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid place-items-center shrink-0 rounded-full font-display font-semibold select-none",
        name ? "bg-brand/15 text-brand" : "bg-muted text-muted-foreground",
        className,
      )}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.38) }}
    >
      {initials(name) || <User style={{ width: size / 2, height: size / 2 }} strokeWidth={1.75} />}
    </span>
  );
}
