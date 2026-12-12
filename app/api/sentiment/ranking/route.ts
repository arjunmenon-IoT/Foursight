import { connection } from "next/server";
import { ranking } from "@/app/lib/sentiment/rank";

// The very first look downloads three months of daily price files. After that, only new ones.
export const maxDuration = 60;

export async function GET() {
  // Asked for at request time, never while building.
  await connection();
  try {
    return Response.json(await ranking(), { headers: { "Cache-Control": "public, max-age=0, s-maxage=30" } });
  } catch (e) {
    console.warn("ranking:", e instanceof Error ? e.message : e);
    return Response.json({ message: "The NSE price files didn't answer" }, { status: 502 });
  }
}
