"use client";
import { useLocalUnreadCount } from "./local-notices";
import { useServerNotifications } from "./server-notification-inbox";

/** Red count on the bell: account alerts plus this device's own notices, the same total the notification center shows. */
export function NotificationBadge() {
  const { state } = useServerNotifications();
  const total = (state?.unread ?? 0) + useLocalUnreadCount();
  return total > 0 ? <span aria-label={total + " unread"} style={{ position: "absolute", top: 0, right: 0, minWidth: 16, height: 16, borderRadius: 12, background: "#dc2626", color: "white", fontSize: 10, textAlign: "center", lineHeight: "16px" }}>{total > 99 ? "99+" : total}</span> : null;
}
