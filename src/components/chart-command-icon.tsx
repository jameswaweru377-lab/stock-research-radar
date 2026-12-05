import type {ReactNode} from "react";
const paths:Record<string,ReactNode>={
 crosshair:<><path d="M12 3v6m0 6v6M3 12h6m6 0h6"/><circle cx="12" cy="12" r="3"/></>,
 trend:<><path d="m5 19 14-14"/><circle cx="5" cy="19" r="2"/><circle cx="19" cy="5" r="2"/></>,
 horizontal:<><path d="M3 12h18"/><circle cx="12" cy="12" r="2" fill="var(--panel)"/></>,
 vertical:<><path d="M12 3v18"/><circle cx="12" cy="12" r="2" fill="var(--panel)"/></>,
 rectangle:<><rect x="4" y="5" width="16" height="14" rx="2"/><path d="M8 5v2m8 10v2"/></>,
 measure:<><path d="m4 16 12-12 4 4L8 20zM8 12l3 3m1-7 3 3m1-7 2 2"/></>,
 fib:<><path d="M4 5h16M4 10h16M4 15h16M4 20h16M5 5l14 15"/></>,
 undo:<><path d="M7 6 3 10l4 4M3 10h11a6 6 0 0 1 0 12"/></>,
 redo:<path d="m17 6 4 4-4 4M21 10H10a6 6 0 0 0 0 12"/>,
 eye:<><path d="M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Z"/><circle cx="12" cy="12" r="2.5"/></>,
 hidden:<><path d="m3 3 18 18M2 12s4-6 10-6c2 0 4 1 5 2m4 4s-4 6-10 6c-2 0-5-1-7-3"/></>,
 trash:<><path d="M4 6h16M9 6V3h6v3m3 0-1 15H7L6 6M10 10v7m4-7v7"/></>,
 candles:<><path d="M6 3v18M12 3v18M18 3v18"/><rect x="4" y="7" width="4" height="7" rx=".5" fill="var(--panel)"/><rect x="10" y="5" width="4" height="8" rx=".5" fill="var(--panel)"/><rect x="16" y="11" width="4" height="7" rx=".5" fill="var(--panel)"/></>,
 indicator:<><path d="m3 16 5-5 4 3 8-8M15 6h5v5"/></>,
 replay:<><path d="M3 12a9 9 0 1 0 3-7M3 3v7h7"/><path d="m11 8 5 4-5 4z"/></>,
 export:<><path d="M12 16V3m-5 5 5-5 5 5M4 14v7h16v-7"/></>,
 focus:<><path d="M9 3H3v6m12-6h6v6M3 15v6h6m12-6v6h-6"/></>,
 symbols:<><rect x="3" y="4" width="18" height="16" rx="2"/><path d="M15 4v16M18 8v1m0 3v1m0 3v1"/></>,
 volume:<><path d="M5 20V11m7 9V4m7 16V8"/></>,
};
export function ChartCommandIcon({name}:{name:string}){return <svg aria-hidden="true" viewBox="0 0 24 24" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" fill="none">{paths[name]}</svg>;}
