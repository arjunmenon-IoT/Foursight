// Screenshots for the README, of the real site with live market data and a made-up account.
//
// Usage:
//   node readme-shots.mjs serve               # backend on :4010 (start it before `next build`)
//   node readme-shots.mjs <siteUrl> <outDir>  # take the screenshots of a built site
//
// Build the site with NEXT_PUBLIC_API_URL=http://127.0.0.1:4010/api/v1. The backend here
// passes every market route to the live backend, so charts, movers and indices are real. The
// account is the sample below, priced at today's live quotes and put in the browser's
// localStorage, where the site keeps it.
//
// Writes WebP files named <page>-<desktop|phone>-<light|dark>.webp into outDir.
// Env: SHOTS ("landing,stock") to take only some.
import fs from "node:fs";
import http from "node:http";

const LIVE = "https://foursight-backend.harshiyer.workers.dev";
const PORT = 4010;

/* ─── Sample account ───────────────────────────────────────────────── */

// [symbol, quantity, average buy price as a share of today's price]
const HOLDINGS = [
  ["RELIANCE", 25, 0.94],
  ["HDFCBANK", 30, 1.03],
  ["INFY", 20, 0.91],
  ["ITC", 100, 0.97],
  ["BHARTIARTL", 15, 0.88],
  ["TITAN", 8, 1.05],
];
const WATCHLIST = ["TCS", "ICICIBANK", "SBIN", "LT", "SUNPHARMA", "MARUTI"];
const START_CASH = 250000; // what everyone starts with
const DAY = 86400000;

const round2 = (n) => Math.round(n * 100) / 100;

async function liveQuotes(symbols) {
  for (const v of ["v2", "v1"]) {
    try {
      const res = await fetch(`${LIVE}/api/${v}/market/quotes?symbols=${symbols.join(",")}`, { signal: AbortSignal.timeout(15000) });
      if (!res.ok) continue;
      const d = await res.json();
      if (d?.quotes && Object.keys(d.quotes).length) return d.quotes;
    } catch {}
  }
  throw new Error("couldn't read live quotes");
}

async function sampleAccount() {
  const q = await liveQuotes([...HOLDINGS.map((h) => h[0]), ...WATCHLIST]);
  console.log(`sample account priced from ${Object.keys(q).length} live quotes`);
  const now = Date.now();
  const price = (s) => Number(q[s]?.price ?? 0);

  const holdings = HOLDINGS.filter(([s]) => price(s) > 0).map(([s, qty, f]) => ({ s, qty, avg: round2(price(s) * f) }));
  const spent = round2(holdings.reduce((t, h) => t + h.qty * h.avg, 0));
  const orders = holdings.map((h, i) => ({ id: i + 1, symbol: h.s, quantity: h.qty, price: h.avg, side: "BUY", time: now - (holdings.length - i) * 3 * DAY }));

  return {
    name: "Demo",
    cash: round2(START_CASH - spent),
    holdings: holdings.map((h) => ({ symbol: h.s, quantity: h.qty, avgPrice: h.avg })),
    orders,
    pending: [],
    watch: WATCHLIST,
    nextId: orders.length + 1,
  };
}

/* ─── Backend ──────────────────────────────────────────────────────── */

const readBody = (req) =>
  new Promise((resolve, reject) => {
    const parts = [];
    req.on("data", (c) => parts.push(c));
    req.on("end", () => resolve(Buffer.concat(parts).toString("utf8")));
    req.on("error", reject);
  });

if (process.argv[2] === "serve") {
  const cors = {
    "access-control-allow-origin": "*",
    "access-control-allow-headers": "*",
    "access-control-allow-methods": "GET, POST, PUT, DELETE, OPTIONS",
  };
  http
    .createServer(async (req, res) => {
      const url = new URL(req.url, "http://x");
      if (req.method === "OPTIONS") {
        res.writeHead(204, cors);
        return res.end();
      }
      // Market routes: v2 ones are GETs, the older v1 ones are POSTs with a small JSON body.
      if (req.method !== "GET" && req.method !== "POST") {
        res.writeHead(405, cors);
        return res.end();
      }
      try {
        const body = req.method === "POST" ? await readBody(req) : undefined;
        const up = await fetch(LIVE + url.pathname + url.search, {
          method: req.method,
          headers: body ? { "content-type": "application/json" } : {},
          body,
          signal: AbortSignal.timeout(20000),
        });
        const buf = Buffer.from(await up.arrayBuffer());
        console.log(`${req.method} ${url.pathname} -> ${up.status}`);
        res.writeHead(up.status, { ...cors, "content-type": up.headers.get("content-type") ?? "application/json" });
        res.end(buf);
      } catch (e) {
        console.log(`${req.method} ${url.pathname} failed: ${e.message}`);
        res.writeHead(502, cors);
        res.end();
      }
    })
    .listen(PORT, "127.0.0.1", () => console.log(`readme backend on http://127.0.0.1:${PORT}`));
} else {
  await shoot();
}

/* ─── Screenshots ──────────────────────────────────────────────────── */

async function shoot() {
  const { chromium } = await import("playwright");
  const sharp = (await import("sharp")).default;
  const BASE = process.argv[2] || "http://localhost:3000";
  const OUT = process.argv[3] || "screenshots";
  fs.mkdirSync(OUT, { recursive: true });

  // [name, path, with the sample account, devices], as the README uses them.
  const PAGES = [
    ["landing", "/", false, ["desktop"]],
    ["dashboard", "/dashboard", true, ["desktop", "phone"]],
    ["stock", "/stocks/RELIANCE", true, ["desktop", "phone"]],
    ["index", "/indices/nifty-50", true, ["desktop", "phone"]],
    ["topmovers", "/topmovers", true, ["desktop"]],
    ["portfolio", "/portfolio", true, ["desktop", "phone"]],
    ["watchlist", "/watchlist", true, ["desktop"]],
  ];
  const DEVICES = {
    desktop: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, width: 1600 },
    phone: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 3, width: 780, isMobile: true, hasTouch: true },
  };
  const ONLY = process.env.SHOTS ? new Set(process.env.SHOTS.split(",")) : null;

  const account = await sampleAccount();
  const browser = await chromium.launch();
  for (const [name, path, sample, devices] of PAGES) {
    if (ONLY && !ONLY.has(name)) continue;
    for (const device of devices) {
      const d = DEVICES[device];
      for (const theme of ["light", "dark"]) {
        const ctx = await browser.newContext({
          viewport: d.viewport,
          deviceScaleFactor: d.deviceScaleFactor,
          isMobile: d.isMobile ?? false,
          hasTouch: d.hasTouch ?? false,
          colorScheme: theme,
          timezoneId: "Asia/Kolkata",
          locale: "en-IN",
        });
        if (sample) await ctx.addInitScript((a) => localStorage.setItem("fs-account:v1", JSON.stringify(a)), account);
        await ctx.addInitScript((t) => {
          try {
            localStorage.setItem("theme", t);
          } catch {}
        }, theme);
        const page = await ctx.newPage();
        // Analytics has nothing to show here.
        await page.route(/\/_vercel\//, (r) => r.abort());
        try {
          await page.goto(BASE + path, { waitUntil: "networkidle", timeout: 45000 });
        } catch {}
        await page.waitForTimeout(3500);
        const png = await page.screenshot();
        const file = `${OUT}/${name}-${device}-${theme}.webp`;
        await sharp(png).resize({ width: d.width }).webp({ quality: 82, effort: 6 }).toFile(file);
        console.log(`${file}  ${Math.round(fs.statSync(file).size / 1024)} KB`);
        await ctx.close();
      }
    }
  }
  await browser.close();
}
