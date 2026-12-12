import { pageMeta } from "@/app/lib/seo";

export const metadata = pageMeta({
  title: "Stock rankings: which NSE stocks to buy or sell",
  description: "Every NSE stock rated buy, hold or sell in plain words, from its price, news, big investors and the market's mood, checked every minute. For practice, not investment advice.",
  path: "/rankings",
  image: "/og/page/rankings",
});

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
