import type { Metadata } from "next";
import { JobBadge } from "@/components/job-badge";
import { NightlyReview } from "@/components/nightly-review";

export const metadata: Metadata = { title: "Nightly review" };

export default function NightlyPage() {
  return <><p><JobBadge job="scores" /></p><NightlyReview /></>;
}
