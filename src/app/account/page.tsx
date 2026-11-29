import type { Metadata } from "next";
import { CloudSync } from "@/components/cloud-sync";
import { WorkspacePreferences } from "@/components/workspace-preferences";

export const metadata: Metadata = { title: "Account & backup", robots: { index: false, follow: false } };
export default function AccountPage() {
  return <div className="studio-stack"><CloudSync /><WorkspacePreferences/></div>;
}
