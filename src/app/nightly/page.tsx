import type { Metadata } from "next";
import { NightlyReview } from "@/components/nightly-review";

export const metadata: Metadata = { title: "Nightly review" };

export default function NightlyPage() {
  return <NightlyReview />;
}
