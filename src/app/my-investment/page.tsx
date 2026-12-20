import type {Metadata} from "next";
import {cookies} from "next/headers";
import {notFound, redirect} from "next/navigation";
import {createHash} from "node:crypto";
import {PersonalHoldings} from "@/components/personal-holdings";
import {accessCookie, ownerFor, privateEnabled} from "@/lib/private-session";

export const metadata: Metadata = {title:"My Holdings", robots:{index:false, follow:false}};
export const dynamic = "force-dynamic";

export default async function MyInvestmentPage() {
  if (!privateEnabled()) notFound();
  const owner = await ownerFor((await cookies()).get(accessCookie)?.value).catch(() => notFound());
  if (!owner) redirect("/login");
  const scope = createHash("sha256").update(owner.id).digest("hex");
  return <PersonalHoldings scope={scope}/>;
}
