import { describe, expect, it, vi } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";

const counts = vi.hoisted(() => ({ server: 0 as number | null, local: 0 }));
vi.mock("./server-notification-inbox", () => ({ useServerNotifications: () => ({ state: counts.server === null ? null : { rows: [], unread: counts.server } }) }));
vi.mock("./local-notices", () => ({ useLocalUnreadCount: () => counts.local }));
const { NotificationBadge } = await import("./notification-badge");

describe("bell badge", () => {
  it("counts this device's unread notices when the account inbox is all read", () => {
    counts.server = 0; counts.local = 1;
    expect(renderToStaticMarkup(<NotificationBadge />)).toContain('aria-label="1 unread"');
  });
  it("adds account and device notices, and still shows when the account inbox is unavailable", () => {
    counts.server = 3; counts.local = 2;
    expect(renderToStaticMarkup(<NotificationBadge />)).toContain(">5<");
    counts.server = null; counts.local = 1;
    expect(renderToStaticMarkup(<NotificationBadge />)).toContain('aria-label="1 unread"');
  });
  it("shows nothing when everything is read", () => {
    counts.server = 0; counts.local = 0;
    expect(renderToStaticMarkup(<NotificationBadge />)).toBe("");
  });
});
