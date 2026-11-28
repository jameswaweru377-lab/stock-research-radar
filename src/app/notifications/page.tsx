import type { Metadata } from "next";
import { NotificationCenter } from "@/components/notification-center";

export const metadata: Metadata = { title: "Notification center" };

export default function NotificationsPage() {
  return <NotificationCenter />;
}
