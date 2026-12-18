import type { Metadata } from "next";
import { JobBadge } from "@/components/job-badge";
import { NotificationCenter } from "@/components/notification-center";

export const metadata: Metadata = { title: "Notification center" };

export default function NotificationsPage() {
  return <><p><JobBadge job="alerts" /></p><NotificationCenter /></>;
}
