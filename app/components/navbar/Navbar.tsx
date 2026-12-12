"use client";
import Link from "next/link";
import { openSearch, warmSearch } from "@/app/components/search/open";
import { SearchShortcut } from "@/app/components/ds/Kbd";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Gauge, History, ListOrdered, Palette, Search, TrendingUp, Vibrate } from "lucide-react";
import { ThemeSwitch } from "@/app/components/theme/ThemeToggle";
import { usePending, waiting } from "@/app/lib/pending";
import { cn } from "@/app/lib/utils";
import { LogoMark } from "@/app/components/ds/Logo";
import { wrap } from "@/app/components/ds/Section";
import { haptic, hapticsEnabled, hapticsSupported, setHapticsEnabled } from "@/app/lib/haptics";
import { useName } from "@/app/lib/profile";
import { UserAvatar } from "@/app/components/ds/UserAvatar";

export const NAV = [
  { href: "/dashboard", label: "Home" },
  { href: "/stocks", label: "Explore" },
  { href: "/portfolio", label: "Portfolio" },
  { href: "/watchlist", label: "Watchlist" },
];

/** A laptop's header has room for these two as well. On phones and tablets they're in the menu. */
const HEADER_NAV = [...NAV, { href: "/rankings", label: "Rankings" }, { href: "/sentiment", label: "Mood" }];

export function isActive(pathname: string, href: string) {
  if (href === "/stocks") return pathname === "/stocks" || pathname === "/topmovers";
  return pathname === href || pathname.startsWith(href + "/");
}

export function Logo({ className }: { className?: string }) {
  return (
    <Link href="/" className={cn("hit flex items-center gap-2.5 shrink-0", className)} aria-label="Foursight home">
      <LogoMark size={32} />
      {/* The wordmark gives way on the narrowest phones so the header never overflows. */}
      <span className="font-display text-[19px] font-semibold tracking-tight max-[379px]:sr-only">Foursight</span>
    </Link>
  );
}

/**
 * Opens search over the current page, straight away in the browser. On laptops it looks
 * like a field; on phones it's an icon. ⌘K or Ctrl+K opens it from anywhere. The links
 * still point at /search, for a new tab or a middle click.
 */
function SearchButton() {
  const pathname = usePathname();
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k" && pathname !== "/search") {
        e.preventDefault();
        openSearch();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [pathname]);

  const onClick = (e: React.MouseEvent) => {
    if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || pathname === "/search") return;
    e.preventDefault();
    openSearch();
  };

  return (
    <>
      <Link
        href="/search"
        scroll={false}
        prefetch={false}
        onClick={onClick}
        onPointerEnter={warmSearch}
        onFocus={warmSearch}
        className="hidden md:flex items-center gap-2 h-10 w-56 xl:w-72 rounded-full bg-muted pl-4 pr-2 text-sm text-muted-foreground hover:text-foreground transition-colors"
      >
        <Search className="h-4 w-4 shrink-0" strokeWidth={2} />
        <span className="flex-1">Search stocks</span>
        <SearchShortcut className="hidden lg:inline-flex" />
      </Link>
      <Link
        href="/search"
        scroll={false}
        prefetch={false}
        onClick={onClick}
        onPointerDown={warmSearch}
        aria-label="Search stocks"
        className="hit md:hidden h-10 w-10 grid place-items-center rounded-full hover:bg-muted"
      >
        <Search className="h-[18px] w-[18px]" strokeWidth={1.75} />
      </Link>
    </>
  );
}

function AccountMenu() {
  const [open, setOpen] = useState(false);
  const name = useName();
  const box = useRef<HTMLDivElement>(null);
  const pathname = usePathname();
  useEffect(() => setOpen(false), [pathname]);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    const esc = (e: KeyboardEvent) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  // Vibration on/off, shown only on phones that can vibrate. Read after mount, since the
  // server can't know the device or the saved choice.
  const [buzz, setBuzz] = useState<boolean | null>(null);
  // Orders waiting for the open, read the first time the menu opens, so Order history says
  // where they are.
  const [opened, setOpened] = useState(false);
  if (open && !opened) setOpened(true);
  const waitingCount = waiting(usePending(opened)).length;
  useEffect(() => setBuzz(hapticsSupported() ? hapticsEnabled() : null), []);

  // Each icon circle is as tall as the two lines of text beside it and sits the same
  // distance from its row's top, bottom and left: 10px on phones (36px circle, 56px row),
  // 12px on desktop (40px circle, 64px row). Rows take the shared rounded highlight
  // (.row-hover) with a radius of the circle's radius plus that distance (18 + 10 = 28,
  // 20 + 12 = 32), so it curves around the circle evenly. The rows sit 6px inside the menu,
  // and the menu's radius is the row's plus those 6px (34, 38), so the corners run parallel.
  const row = "group flex w-full items-center gap-3 min-h-14 md:min-h-16 p-2.5 md:p-3 text-left text-foreground [--row-radius:28px] md:[--row-radius:32px]";
  const item = cn(row, "row-hover");
  const icon = (I: typeof History, tone = "bg-muted group-hover:bg-background") => (
    <span className={cn("h-9 w-9 md:h-10 md:w-10 shrink-0 grid place-items-center rounded-full transition-colors", tone)}>
      <I className="h-[18px] w-[18px] md:h-5 md:w-5" strokeWidth={1.75} />
    </span>
  );
  const text = (title: string, sub?: string) => (
    <span className="min-w-0">
      <span className="block text-sm leading-5 md:text-[15px] md:leading-[22px] font-medium">{title}</span>
      {sub && <span className="block text-xs leading-4 md:text-[13px] md:leading-[18px] text-muted-foreground">{sub}</span>}
    </span>
  );
  return (
    <div ref={box} className="relative">
      <button
        onClick={() => setOpen(!open)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label="Account"
        className="hit h-9 w-9 grid place-items-center rounded-full bg-muted text-muted-foreground hover:text-foreground transition-colors"
      >
        {/* Same 36px circle with or without a name. */}
        <UserAvatar name={name} size={36} />
      </button>
      <div
          role="menu"
          data-closed={open ? undefined : ""}
          aria-hidden={!open}
          className="menu-pop absolute right-0 mt-2 w-[272px] md:w-[312px] max-w-[calc(100vw-2rem)] p-1.5 rounded-[34px] md:rounded-[38px] bg-popover shadow-[0_16px_48px_-12px_rgb(0_0_0/0.35)] ring-1 ring-border z-50 overflow-hidden"
        >
          <Link role="menuitem" href="/settings" className={item}>
            <UserAvatar name={name} size={36} className="md:!h-10 md:!w-10 md:!text-[15px]" />
            {name ? text(name, "Settings") : text("Settings", "Your name and practice money")}
          </Link>
          <div className="h-px -mx-1.5 my-1.5 bg-border" />
          <Link role="menuitem" href="/portfolio/orders" className={item}>
            {icon(History)}
            {text("Order history", waitingCount ? `${waitingCount} waiting for the open` : "Every order you’ve placed")}
          </Link>
          <Link role="menuitem" href="/topmovers" className={item}>
            {icon(TrendingUp)}
            {text("Top movers", "Today’s biggest moves")}
          </Link>
          <Link role="menuitem" href="/rankings" className={item}>
            {icon(ListOrdered)}
            {text("Stock rankings", "What to buy and what to avoid")}
          </Link>
          <Link role="menuitem" href="/sentiment" className={item}>
            {icon(Gauge)}
            {text("Market mood", "Fear or greed today")}
          </Link>
          {buzz != null && (
            <button
              type="button"
              role="menuitemcheckbox"
              aria-checked={buzz}
              onClick={() => {
                setHapticsEnabled(!buzz);
                setBuzz(!buzz);
                if (!buzz) haptic("select");
              }}
              className={item}
            >
              {icon(Vibrate)}
              {text("Vibration", buzz ? "On" : "Off")}
            </button>
          )}
          <div className={row}>
            {icon(Palette, "bg-muted")}
            <span className="flex-1 min-w-0">{text("Theme")}</span>
            <ThemeSwitch />
          </div>
        </div>
    </div>
  );
}

export default function Navbar(_props: { logStatus?: boolean }) {
  const pathname = usePathname();
  // At the very top the bar sits on the page with no line; once the page scrolls under it, a hairline fades in.
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 4);
    on();
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);

  return (
    <header
      className={cn(
        "site-header sticky top-0 z-40 bg-background/85 backdrop-blur-xl border-b transition-colors duration-200",
        scrolled ? "border-border" : "border-transparent"
      )}
    >
      <div className={cn(wrap, "h-16 flex items-center gap-3 md:gap-10")}>
        <Logo />

        {/* Plain text links. The current page is in full colour; the rest are muted. */}
          <nav className="hidden md:flex items-center gap-8" aria-label="Main">
            {HEADER_NAV.map((n) => {
              const on = isActive(pathname, n.href);
              return (
                <Link
                  key={n.href}
                  href={n.href}
                  aria-current={on ? "page" : undefined}
                  className={cn("hit text-[15px] font-medium transition-colors", on ? "text-foreground" : "text-muted-foreground hover:text-foreground", !NAV.includes(n) && "hidden lg:block")}
                >
                  {n.label}
                </Link>
              );
            })}
          </nav>

        <div className="ml-auto flex items-center gap-1 md:gap-2 min-w-0">
          <SearchButton />
          <AccountMenu />
        </div>
      </div>
    </header>
  );
}
