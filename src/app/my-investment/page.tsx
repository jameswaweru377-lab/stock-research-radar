import { redirect } from "next/navigation";

/** The connected portfolio was removed; the paper portfolio is the only one now. */
export default function MyInvestmentPage(): never {
  redirect("/portfolio");
}
