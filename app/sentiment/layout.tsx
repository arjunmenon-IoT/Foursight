import { pageMeta } from "@/app/lib/seo";

export const metadata = pageMeta({
  title: "Market mood: fear or greed in Indian stocks today",
  description: "How fearful or greedy the Indian market looks today, from India VIX, FII and DII flows, the Nifty put-call ratio, breadth and momentum, with the latest headlines.",
  path: "/sentiment",
  image: "/og/page/sentiment",
});

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
