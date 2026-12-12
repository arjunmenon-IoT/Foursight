import { ranking } from "@/app/lib/sentiment/rank";
import type { StockCheck } from "@/app/lib/sentiment/rank-score";

export const maxDuration = 60;

/** Buy, hold or sell for one stock, from the same look at the market as the rankings page. */
export async function GET(_req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const symbol = decodeURIComponent((await params).symbol).toUpperCase();
  try {
    const { rows, ...check } = await ranking();
    const row = rows.find((r) => r.symbol === symbol);
    if (!row) return Response.json({ message: "Not in today's rankings" }, { status: 404 });
    return Response.json({ ...check, row, total: rows.length } satisfies StockCheck, { headers: { "Cache-Control": "public, max-age=0, s-maxage=30" } });
  } catch (e) {
    console.warn("verdict:", e instanceof Error ? e.message : e);
    return Response.json({ message: "The NSE price files didn't answer" }, { status: 502 });
  }
}
