"use client";
import type { ReactNode, MouseEvent } from "react";

/** A conventional, keyboard-accessible symbol link remains the canonical target.
 * Clicking a noninteractive table cell activates that link, never a chart shortcut. */
export function MarketSymbolRow({children}:{children:ReactNode}) {
 const activate=(event:MouseEvent<HTMLTableRowElement>)=>{
  if(event.defaultPrevented||event.button!==0||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
  if(!(event.target instanceof Element)||event.target.closest("a,button,summary,details,input,select,textarea")||window.getSelection()?.toString())return;
  event.currentTarget.querySelector<HTMLAnchorElement>("a.radar-market-identity")?.click();
 };
 return <tr className="radar-market-symbol-row" onClick={activate}>{children}</tr>;
}
