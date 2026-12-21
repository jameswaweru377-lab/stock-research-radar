import type {ReactNode} from "react";
import Link from "next/link";
import styles from "./studio-dashboard.module.css";

const day = new Intl.DateTimeFormat("en-GB", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
const clock = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi", hour12: false });
const asDate = (value: string | null) => value && Number.isFinite(Date.parse(value)) ? new Date(value) : null;
export const dayLabel = (value: string | null) => { const parsed = asDate(value); return parsed ? day.format(parsed) : "Unavailable"; };
export const timestamp = (value: string | null) => { const parsed = asDate(value); return parsed ? `${clock.format(parsed)} EAT` : "Unavailable"; };

export const pct = (value: number | null) => value !== null && Number.isFinite(value) ? `${value > 0 ? "+" : ""}${value.toFixed(1)}%` : "—";
export const tone = (value: number | null) => value === null || !Number.isFinite(value) ? "muted" : value > 0 ? "positive" : value < 0 ? "negative" : "neutral";

type StudioIcon = "report" | "target" | "news" | "alert" | "bars" | "layers" | "trend" | "check" | "arrow" | "refresh" | "info" | "clock";
const iconPaths: Record<StudioIcon, ReactNode> = {
  report: <><path d="M6 3h8l4 4v14H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2Z M14 3v5h5 M8 12h7 M8 16h7 M8 7h2" /></>,
  target: <><circle cx="12" cy="12" r="9.3"/><circle cx="12" cy="12" r="5.5"/><circle cx="12" cy="12" r="1.5"/><path d="m12 12 9-9m-5 0h5v5"/></>,
  news: <><rect x="3" y="4" width="17" height="15" rx="2"/><path d="M8 8h9M8 11h9M8 14h5M2 8v12a2 2 0 0 0 2 2h17a2 2 0 0 0 2-2V7"/></>,
  alert: <><path d="m10.2 3.7-8.5 15A1.7 1.7 0 0 0 3.2 21h17.6a1.7 1.7 0 0 0 1.5-2.3l-8.5-15a2 2 0 0 0-3.6 0Z M12 8v5"/><circle cx="12" cy="17" r=".8"/></>,
  bars: <><rect x="3" y="14" width="4" height="7" rx=".6"/><rect x="10" y="9" width="4" height="12" rx=".6"/><rect x="17" y="3" width="4" height="18" rx=".6"/></>,
  layers: <><path d="m12 3 10 5-10 5L2 8 12 3Z M2 12l10 5 10-5M2 16l10 5 10-5"/></>,
  trend: <path d="m3 17 7-7 4 4 7-9m-6 0h6v6"/>,
  check: <path d="m4 12 5 5L20 6"/>,
  arrow: <path d="M4 12h15m-5-5 5 5-5 5"/>,
  refresh: <path d="M20 10a8 8 0 0 0-14-4L4 8m0-5v5h5M4 14a8 8 0 0 0 14 4l2-2m0 5v-5h-5"/>,
  info: <><circle cx="12" cy="12" r="9.5"/><path d="M12 11v6m0-10v.5"/></>,
  clock: <><circle cx="12" cy="12" r="9.5"/><path d="M12 6v6l4 2"/></>,
};
function Icon({ name, size = 21 }: { name: StudioIcon; size?: number }) {
  return <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{iconPaths[name]}</svg>;
}
export function SectionTitle({ icon, children, id, warning = false }: { icon: StudioIcon; children: ReactNode; id?: string; warning?: boolean }) {
  return <h2 className={styles.sectionTitle} id={id}><span className={styles.titleIcon} data-warning={warning}><Icon name={icon} size={24} /></span>{children}</h2>;
}
export function Chip({ children, kind = "neutral" }: { children: ReactNode; kind?: string }) {
  return <span className={styles.chip} data-tone={kind}>{children}</span>;
}
export function Empty({ children }: { children: ReactNode }) { return <p className={styles.empty}>{children}</p>; }
export function More({ href, children }: { href: string; children: ReactNode }) {
  return <Link className={styles.more} href={href}>{children}<Icon name="arrow" size={15}/></Link>;
}
