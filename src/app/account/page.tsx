import type { Metadata } from "next";
import { CloudSync } from "@/components/cloud-sync";

export const metadata: Metadata = { title: "Account & backup", robots: { index: false, follow: false } };
export default function AccountPage() {
  return <CloudSync />;
}
