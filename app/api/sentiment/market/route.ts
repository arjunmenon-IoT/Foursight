import { connection } from "next/server";
import { marketMood } from "@/app/lib/sentiment/mood";

export async function GET() {
  // Asked for at request time, never while building.
  await connection();
  const mood = await marketMood();
  if (!mood) return Response.json({ message: "The sources didn't answer" }, { status: 502 });
  return Response.json(mood, { headers: { "Cache-Control": "public, s-maxage=180, stale-while-revalidate=600" } });
}
