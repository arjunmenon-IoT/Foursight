import { connection } from "next/server";
import { ranking } from "@/app/lib/sentiment/rank";

// The first visitor after a quiet spell waits for about fifteen downloads.
export const maxDuration = 60;

export async function GET() {
  // Asked for at request time, never while building.
  await connection();
  try {
    return Response.json(await ranking(), { headers: { "Cache-Control": "public, s-maxage=900, stale-while-revalidate=86400" } });
  } catch (e) {
    console.warn("ranking:", e instanceof Error ? e.message : e);
    return Response.json({ message: "The NSE price files didn't answer" }, { status: 502 });
  }
}
