import { pageMeta } from "@/app/lib/seo";

export const metadata = pageMeta({
  title: "Stock rankings: every NSE stock from buy to avoid",
  description: "Every NSE stock ranked from the strongest buy to the strongest avoid, by price trend, news, filings, options and big deals. For practice, not investment advice.",
  path: "/rankings",
  image: "/og/page/rankings",
});

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
