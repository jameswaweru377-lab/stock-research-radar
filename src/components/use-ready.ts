"use client";
import { useSyncExternalStore } from "react";
const never = () => () => {};
/** False on the server and during the first browser render, so text that depends on the clock cannot disagree between them. */
export const useReady = () => useSyncExternalStore(never, () => true, () => false);
