"use client";
import {useState,type FormEvent} from "react";
import {changeEvent} from "./use-paper-ledger";
import {
  approveOrder, createPortfolio, parseCents, parseShares, proposeOrder, readPortfolio,
  setKillSwitch, updateMark, writePortfolio,
  type OrderInput, type Outcome, type Portfolio, type PortfolioEvent, type Proposal,
} from "@/lib/paper-portfolio";

const now = () => new Date().toISOString();
type Draft = { side: OrderInput["side"]; symbol: string; sector: string; quantity: string; price: string; fee: string };
const initialDraft: Draft = { side: "buy", symbol: "", sector: "", quantity: "", price: "", fee: "0.00" };
type Notice = { type: "error" | "success"; message: string } | null;

export function eventLabel(event: PortfolioEvent, usd: (cents:number)=>string) {
  switch (event.kind) {
    case "start": return ["Ledger initialized", usd(event.cashCents) + " virtual cash"];
    case "fill": return [
      (event.order.side === "buy" ? "Simulated buy" : "Simulated sell") + " · " + event.order.symbol,
      event.order.quantity + " shares at " + usd(event.order.priceCents) + " · fee " + usd(event.order.feeCents),
    ];
    case "mark": return ["Hypothetical mark · " + event.symbol, usd(event.priceCents) + " per share"];
    case "kill": return ["Kill switch " + (event.enabled ? "activated" : "released"), event.enabled ? "All simulated orders blocked" : "Other risk controls remain in force"];
  }
}

/**
 * The original hypothetical-price paper-ledger controls remain available as a
 * controller, even though the current ticket UI uses reviewed market quotes.
 * Initialization, manual order review/confirmation, marks and the kill switch
 * keep their original browser-local storage and risk checks.
 */
export function usePaperManualLedger(portfolio: Portfolio | null, clearQuotedProposal: () => void) {
  const [startingCash, setStartingCash] = useState("1000.00");
  const [draft, setDraft] = useState<Draft>(initialDraft);
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [notice, setNotice] = useState<Notice>(null);
  const [markSymbol, setMarkSymbol] = useState("");
  const [markPrice, setMarkPrice] = useState("");
  const [visibleEvents, setVisibleEvents] = useState(10);

  function showError(message: string) {
    setNotice({ type: "error", message });
  }

  function persist(result: Outcome<Portfolio>, message: string) {
    if (!result.ok) { showError(result.error); return false; }
    if (!writePortfolio(result.value)) {
      showError("The local ledger could not be saved or changed in another tab. No new action was recorded here.");
      return false;
    }
    window.dispatchEvent(new Event(changeEvent));
    setNotice({ type: "success", message });
    setProposal(null);
    clearQuotedProposal();
    return true;
  }

  function currentLedger() {
    const latest = readPortfolio();
    if (latest.status === "ready") return latest.portfolio;
    showError("The local ledger is unavailable. Refresh this page before continuing.");
    return null;
  }

  function startLedger(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const latest = readPortfolio();
    if (latest.status !== "empty") { showError("A ledger exists or storage is unavailable. Refresh this page."); return; }
    const cents = parseCents(startingCash);
    if (cents === null) { showError("Enter a USD amount with no more than two decimal places."); return; }
    persist(createPortfolio(cents, now()), "Virtual cash ledger initialized. No actual funds were moved.");
  }

  function changeDraft<K extends keyof Draft>(key: K, value: Draft[K]) {
    setDraft(current => ({ ...current, [key]: value }));
    setProposal(null);
    setNotice(null);
  }

  function reviewOrder(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProposal(null);
    const latest = currentLedger();
    if (!latest) return;
    const quantity = parseShares(draft.quantity);
    const priceCents = parseCents(draft.price);
    const feeCents = parseCents(draft.fee);
    if (quantity === null || priceCents === null || feeCents === null) {
      showError("Use positive shares (up to four decimals) and USD amounts with up to two decimal places.");
      return;
    }
    const knownSector = latest.positions.find(position => position.symbol === draft.symbol.trim().toUpperCase())?.sector;
    const result = proposeOrder(latest, { side: draft.side, symbol: draft.symbol, sector: knownSector ?? draft.sector, quantity, priceCents, feeCents });
    if (!result.ok) { showError(result.error); return; }
    setProposal(result.value);
    setNotice({ type: "success", message: "Proposal passed the local risk checks. Review the terms before confirming a simulated fill." });
  }

  function confirmOrder() {
    if (!proposal) return;
    const latest = currentLedger();
    if (!latest) return;
    if (persist(approveOrder(latest, proposal, now()), "Simulated fill recorded in this browser. No order was submitted anywhere.")) {
      setDraft(initialDraft);
    }
  }

  function toggleKill() {
    const latest = currentLedger();
    if (!latest) return;
    const enabled = !latest.killSwitch;
    persist(setKillSwitch(latest, enabled, now()), enabled ? "Kill switch activated. All simulated orders are blocked." : "Kill switch released. Drawdown and concentration limits still apply.");
  }

  function submitMark(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const latest = currentLedger();
    if (!latest) return;
    const cents = parseCents(markPrice);
    if (cents === null) { showError("Enter a hypothetical USD mark with up to two decimal places."); return; }
    if (persist(updateMark(latest, markSymbol, cents, now()), "Hypothetical mark saved and drawdown recalculated.")) setMarkPrice("");
  }

  const held = portfolio?.positions.find(position => position.symbol === draft.symbol.trim().toUpperCase());
  const proposalStale = proposal && portfolio && (proposal.revision !== portfolio.events.length || proposal.ledgerStartedAt !== portfolio.events[0].at || portfolio.killSwitch);


  return {
    startingCash,setStartingCash,draft,proposal,setProposal,notice,setNotice,
    markSymbol,setMarkSymbol,markPrice,setMarkPrice,visibleEvents,setVisibleEvents,
    startLedger,changeDraft,reviewOrder,confirmOrder,toggleKill,submitMark,held,proposalStale,
  };
}
