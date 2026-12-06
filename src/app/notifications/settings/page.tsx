import type { Metadata } from "next";
import { NotificationCenter } from "@/components/notification-center";

export const metadata: Metadata = { title: "Notification settings" };

export default function NotificationSettingsPage() {
  return <NotificationCenter settings/>;
}
