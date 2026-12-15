import { redirect } from "next/navigation";

/** Momentum now lives inside Ranked as its "Rising steadily" view. Old links and bookmarks land there. */
export default function MomentumRadarPage(): never {
  redirect("/ranked?view=rising");
}
