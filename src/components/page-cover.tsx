import type { ReactNode } from "react";
import type { BusinessKind } from "../lib/business-color";

/** Simple shapes that belong to the report covers and page tops. */
export const art = {
  map: <><rect x="0" y="60" width="150" height="180" fill="#ffbe0b"/><rect x="156" y="0" width="144" height="110" fill="#ff7438"/><rect x="156" y="116" width="66" height="124" fill="#5cbcf5"/><rect x="228" y="116" width="72" height="124" fill="#cf2a6f"/></>,
  arch: <><path d="M30 240V130a60 60 0 0 1 120 0v110z" fill="#17235e"/><path d="M150 240V80a60 60 0 0 1 120 0v160z" fill="#fff"/><circle cx="210" cy="80" r="30" fill="#ff7438"/></>,
  stair: <><path d="M-60 240v-18h60v-32h60v-45h60v-45h60V55h60V10h400v230z" fill="#8fd6d3"/><circle cx="60" cy="80" r="36" fill="#ffbe0b"/></>,
  pill: <g transform="rotate(-35 150 130)"><rect x="40" y="90" width="110" height="80" rx="40" fill="#fff"/><path d="M110 90h50v80h-50z" fill="#fff"/><rect x="160" y="90" width="100" height="80" rx="40" fill="#ffbe0b"/><path d="M150 90h50v80h-50z" fill="#ffbe0b"/></g>,
  wave: <><path d="M-300 150q37-60 75 0t75 0 75 0 75 0 75 0 75 0 75 0 75 0 75 0 75 0 75 0v90H-300z" fill="#17235e"/><path d="M-300 190q37-50 75 0t75 0 75 0 75 0 75 0 75 0 75 0 75 0 75 0 75 0 75 0v50H-300z" fill="#2448e8"/><circle cx="220" cy="60" r="38" fill="#cf2a6f"/></>,
  dots: <><path d="M0 240A120 120 0 0 1 120 120v120z" fill="#17235e"/><circle cx="180" cy="180" r="60" fill="#fff"/><path d="M240 240V120a60 60 0 0 1 60 60v60z" fill="#cf2a6f"/><path d="M120 120A60 60 0 0 1 180 60v60z" fill="#ff7438"/><circle cx="240" cy="62" r="34" fill="#17235e"/></>,
};

/** The colored top of a page: title, one sentence, its buttons and a small drawing. */
export function PageCover({ kind, shape, title, lede, children }: { kind: BusinessKind | "good"; shape: keyof typeof art; title: ReactNode; lede: ReactNode; children?: ReactNode }) {
  return <header className="d-hero page-cover" data-kind={kind}><div><h1>{title}</h1><p>{lede}</p>{children && <div className="d-row page-cover-actions">{children}</div>}</div>
    <svg viewBox="0 0 300 240" preserveAspectRatio="xMaxYMax meet" aria-hidden="true">{art[shape]}</svg></header>;
}
