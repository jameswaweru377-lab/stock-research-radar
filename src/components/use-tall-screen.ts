"use client";
import { useSyncExternalStore } from "react";

/** A desktop screen turned upright, like 1080 by 1920. */
const query = "(min-width:700px) and (max-width:1300px) and (min-height:1000px) and (orientation:portrait)";
const subscribe = (tell: () => void) => { const media = window.matchMedia(query); media.addEventListener("change", tell); return () => media.removeEventListener("change", tell); };
export const useTallScreen = () => useSyncExternalStore(subscribe, () => window.matchMedia(query).matches, () => false);
