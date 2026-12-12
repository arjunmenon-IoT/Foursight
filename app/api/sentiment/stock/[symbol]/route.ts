import { symbols } from "@/app/components/symbols";
import { stockMood } from "@/app/lib/sentiment/mood";

const listed = new Set(symbols.map((s: any) => s.Scrip as string));

export async function GET(_req: Request, { params }: { params: Promise<{ symbol: string }> }) {
  const symbol = decodeURIComponent((await params).symbol).toUpperCase();
  // Only stocks we list, so this can't be used to send other searches to the sources.
  if (!listed.has(symbol)) return Response.json({ message: "Unknown symbol" }, { status: 404 });
  const mood = await stockMood(symbol);
  if (!mood) return Response.json({ message: "The sources didn't answer" }, { status: 502 });
  return Response.json(mood, { headers: { "Cache-Control": "public, s-maxage=300, stale-while-revalidate=900" } });
}
