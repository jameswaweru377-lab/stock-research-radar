"use client";

import { useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  applyCloudImport, parseCloudSnapshot, planWorkspaceImport, readLocalWorkspace,
  type AccountStatus, type WorkspaceSnapshot,
} from "../lib/cloud-sync";
import styles from "./cloud-sync.module.css";

async function accountRequest(body?: object, signal?: AbortSignal) {
  const response = await fetch("/api/account", {
    method: body ? "POST" : "GET", credentials: "same-origin", cache: "no-store", signal,
    ...(body ? { headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {}),
  });
  const value = await response.json();
  if (!response.ok) throw new Error(typeof value?.error === "string" ? value.error : "The account service is unavailable.");
  return value;
}
function asStatus(value: unknown): AccountStatus {
  if (!value || typeof value !== "object" || !("configured" in value) ||
      typeof value.configured !== "boolean" || !("account" in value)) throw new Error("Invalid account response.");
  if (value.account === null) return { configured: value.configured, account: null };
  const account = value.account;
  if (typeof account !== "object" || !account || !("id" in account) || typeof account.id !== "string" ||
      !("email" in account) || typeof account.email !== "string") throw new Error("Invalid account response.");
  return { configured: value.configured, account: { id: account.id, email: account.email } };
}
function Preview({ data }: { data: WorkspaceSnapshot }) {
  return (
    <div className={styles.preview}>
      <p><strong>{data.symbols.length}</strong> saved watchlist symbols · <strong>{data.notes.length}</strong> research cards</p>
      {data.symbols.length > 0 && <p className={styles.symbols}>{data.symbols.join(", ")}</p>}
      {data.notes.length > 0 && (
        <details>
          <summary>Review research cards and note text</summary>
          <ul className={styles.notes}>
            {data.notes.map(card => <li key={card.symbol}><strong>{card.symbol}</strong><span>{card.stage}</span><p>{card.note || "No note text."}</p></li>)}
          </ul>
        </details>
      )}
    </div>
  );
}

export function CloudSync() {
  const [status, setStatus] = useState<AccountStatus | null>(null);
  const [busy, setBusy] = useState(true);
  const [message, setMessage] = useState("");
  const [local, setLocal] = useState<WorkspaceSnapshot | null>(null);
  const [cloud, setCloud] = useState<{ snapshot: WorkspaceSnapshot; local: WorkspaceSnapshot } | null>(null);
  const [allowUpload, setAllowUpload] = useState(false);
  const [allowImport, setAllowImport] = useState(false);
  const account = status?.account;

  useEffect(() => {
    const controller = new AbortController();
    accountRequest(undefined, controller.signal).then(value => {
      if (!controller.signal.aborted) setStatus(asStatus(value));
    }).catch(() => {
      if (!controller.signal.aborted) setMessage("Account status is unavailable. Your local workspace still works.");
    }).finally(() => { if (!controller.signal.aborted) setBusy(false); });
    return () => controller.abort();
  }, []);

  function resetPreviews() { setLocal(null); setCloud(null); setAllowUpload(false); setAllowImport(false); }
  async function run(task: () => Promise<void>) {
    setBusy(true); setMessage("");
    try { await task(); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Account operation could not complete."); }
    finally { setBusy(false); }
  }
  function refresh() {
    void run(async () => { resetPreviews(); setStatus(asStatus(await accountRequest())); setMessage("Account status checked."); });
  }
  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const email = String(fields.get("email") ?? "");
    const password = String(fields.get("password") ?? "");
    form.reset();
    void run(async () => {
      resetPreviews();
      setStatus(asStatus(await accountRequest({ action: "sign-in", email, password })));
      setMessage("Signed in. No workspace data was uploaded.");
    });
  }
  function signOut() {
    if (!account) return;
    void run(async () => {
      const value = await accountRequest({ action: "sign-out", accountId: account.id });
      setStatus(asStatus(value)); resetPreviews();
      setMessage(value.providerSessionRevoked ? "Signed out of this workspace session." : "Signed out locally. No refresh token is retained; any provider access token expires according to its configured lifetime.");
    });
  }
  function prepareUpload() {
    setMessage(""); setAllowUpload(false); setLocal(null);
    try { setLocal(readLocalWorkspace(window.localStorage)); }
    catch (error) { setMessage(error instanceof Error ? error.message : "Browser storage is unavailable. No upload was prepared."); }
  }
  function upload() {
    if (!account || !local || !allowUpload) return;
    void run(async () => {
      if (JSON.stringify(readLocalWorkspace(window.localStorage)) !== JSON.stringify(local)) {
        setLocal(null); setAllowUpload(false); throw new Error("Local data changed. Review a fresh upload preview.");
      }
      const { result } = await accountRequest({ action: "upload", accountId: account.id, confirmation: "upload-additions-only", snapshot: local });
      if (!result || !Number.isInteger(result.savedSymbols) || !Number.isInteger(result.savedNotes) ||
          !Array.isArray(result.skippedConflicts) || !Array.isArray(result.failed)) throw new Error("Upload status could not be verified. Preview cloud data before retrying.");
      resetPreviews();
      setMessage(`Added ${result.savedSymbols} watchlist symbols and ${result.savedNotes} research cards. Existing cloud values were kept.` +
        (result.skippedConflicts.length ? ` Conflicting cloud cards kept: ${result.skippedConflicts.join(", ")}.` : "") +
        (result.failed.length ? ` Completion could not be verified for ${result.failed.join(", ")}. Review cloud data before retrying.` : ""));
    });
  }
  function previewCloud() {
    if (!account) return;
    void run(async () => {
      setCloud(null); setAllowImport(false);
      const currentLocal = readLocalWorkspace(window.localStorage);
      const value = await accountRequest({ action: "preview-cloud", accountId: account.id });
      setCloud({ snapshot: parseCloudSnapshot(value.snapshot), local: currentLocal });
      setMessage("Cloud data previewed. Nothing was added to browser storage yet.");
    });
  }
  function importCloud() {
    if (!account || !cloud || !allowImport) return;
    void run(async () => {
      const current = asStatus(await accountRequest());
      if (current.account?.id !== account.id) { resetPreviews(); setStatus(current); throw new Error("Account changed. Review cloud data again."); }
      if (JSON.stringify(readLocalWorkspace(window.localStorage)) !== JSON.stringify(cloud.local)) {
        setCloud(null); setAllowImport(false); throw new Error("Local data changed. Review a fresh cloud preview.");
      }
      const result = applyCloudImport(window.localStorage, cloud.snapshot);
      window.dispatchEvent(new Event("radar:watchlist"));
      window.dispatchEvent(new Event("radar:research-board"));
      resetPreviews();
      setMessage(`Added ${result.savedSymbols} watchlist symbols and ${result.savedNotes} research cards locally. Existing local values were kept.` +
        (result.conflicts.length ? ` Conflicting local cards kept: ${result.conflicts.join(", ")}.` : "") +
        (result.unsupportedNotes.length ? ` Cards outside the current research universe skipped: ${result.unsupportedNotes.join(", ")}.` : "") +
        (result.failed.length ? ` Browser storage could not save ${result.failed.join(", ")}. Review before retrying.` : ""));
    });
  }
  let importSummary: ReturnType<typeof planWorkspaceImport> | null = null;
  let importLimit = false;
  if (cloud) {
    try { importSummary = planWorkspaceImport(cloud.local, cloud.snapshot, true); }
    catch { importLimit = true; }
  }

  return (
    <section className={styles.workspace}>
      <header className={styles.header}>
        <div><p className="eyebrow">Personal workspace</p><h1>Account &amp; backup</h1><p>Optional, manual copying of watchlists and research cards between your browser and a private account.</p></div>
        <span className={styles.badge}>{busy ? "Checking / working…" : account ? "Signed in" : status?.configured ? "Sign-in available" : "Local only"}</span>
      </header>
      <div className={styles.privacy}>
        <h2>Private by default</h2>
        <p>Research remains on this device until you explicitly prepare and confirm an upload. Historical CSV files, indicators, strategy results, paper balances, transactions and saved screens are excluded. Both directions add missing records only; an existing value at the destination wins and is never deleted or overwritten.</p>
        <p>Default demo symbols and empty research cards are not uploaded. This is manual backup and import, not automatic or live synchronization.</p>
      </div>
      <p className={styles.message} role="status" aria-live="polite">{message || (busy ? "Working…" : "No account operation in progress.")}</p>

      {status === null && !busy && <section className="panel"><div className={styles.card}><h2>Account service unavailable</h2><p>Keep using Radar locally. No workspace data has been sent.</p><button className="control" onClick={refresh}>Check account status</button></div></section>}
      {status && !status.configured && <section className="panel"><div className={styles.card}>
        <h2>Cloud backup is not configured</h2><p>The optional account service is disabled until its authenticated database connection and security policies are verified. You can still use every local research and paper-trading feature.</p>
        <div className={styles.actions}><Link className="action" href="/watchlist">View watchlist</Link><Link className="control" href="/research-board">Research board</Link><button className="control" onClick={refresh} disabled={busy}>Check again</button></div>
      </div></section>}
      {status?.configured && !account && <section className="panel"><div className={styles.card}>
        <h2>Sign in to your existing Radar account</h2><p>The password is sent to the configured authentication provider through the same-origin account service. No token is stored in browser-readable storage. This sign-in supports existing email/password accounts; registration, recovery and MFA must be handled with the account provider. An email-confirmed account is required.</p>
        <details className={styles.preview}>
          <summary>First-time account setup</summary>
          <p>The project administrator can create a private user in the dedicated Supabase project: Authentication → Users → Add user → Create user. Use an email you control, choose a unique strong password privately, and follow the provider’s confirmation requirements. Then return here to sign in. Do not send a password in chat or GitHub.</p>
          <a href="https://supabase.com/dashboard" target="_blank" rel="noopener noreferrer" className="control">Open Supabase dashboard</a>
          <p>Public signup and password recovery are not available here; they require separate email delivery, redirect and MFA review.</p>
        </details>
        <form className={styles.form} onSubmit={signIn}>
          <label>Email address<input name="email" type="email" autoComplete="email" required maxLength={254} disabled={busy}/></label>
          <label>Password<input name="password" type="password" autoComplete="current-password" required maxLength={256} disabled={busy}/></label>
          <button type="submit" className="action" disabled={busy}>Sign in</button>
        </form>
      </div></section>}
      {account && <>
        <section className="panel"><div className={styles.card}>
          <h2>Signed in</h2><p className={styles.accountEmail}>{account.email}</p>
          <p>The browser session lasts at most 15 minutes. Sign in again if it expires. No refresh token is retained. Sign out does not delete local browser storage.</p>
          <div className={styles.actions}><button className="control" onClick={refresh} disabled={busy}>Check session</button><button className="control" onClick={signOut} disabled={busy}>Sign out</button></div>
        </div></section>
        <div className={styles.grid}>
          <section className="panel"><div className={styles.card}>
            <p className="eyebrow">Browser to account</p><h2>Back up local additions</h2><p>Review exactly what will be sent. Existing cloud symbols and cards remain unchanged.</p>
            <button className="control" onClick={prepareUpload} disabled={busy}>Prepare local upload</button>
            {local && <>
              <Preview data={local}/>
              {local.symbols.length + local.notes.length === 0 ? <p>No explicitly saved local records to upload.</p> : <>
                <label className={styles.consent}><input type="checkbox" checked={allowUpload} onChange={e => setAllowUpload(e.target.checked)} disabled={busy}/>I consent to sending the displayed watchlist and research card data to my signed-in account.</label>
                <button className="action" onClick={upload} disabled={busy || !allowUpload}>Confirm upload of additions</button>
              </>}
            </>}
          </div></section>
          <section className="panel"><div className={styles.card}>
            <p className="eyebrow">Account to browser</p><h2>Restore missing records</h2><p>Fetch a private cloud preview. Nothing changes locally until you confirm the import.</p>
            <button className="control" onClick={previewCloud} disabled={busy}>Preview cloud data</button>
            {cloud && <>
              <Preview data={cloud.snapshot}/>
              {importLimit && <p>The combined data exceeds supported limits. No import is available.</p>}
              {importSummary && <>
                <p>{importSummary.addedSymbols.length} symbols and {importSummary.addedNotes.length} cards can be added. {importSummary.conflicts.length} existing local cards are kept. {importSummary.unsupportedNotes.length} cards outside the current research universe are skipped.</p>
                {(importSummary.addedSymbols.length + importSummary.addedNotes.length > 0) && <>
                  <label className={styles.consent}><input type="checkbox" checked={allowImport} onChange={e => setAllowImport(e.target.checked)} disabled={busy}/>I want to add these missing records to this browser.</label>
                  <button className="action" onClick={importCloud} disabled={busy || !allowImport}>Confirm local import</button>
                </>}
              </>}
            </>}
          </div></section>
        </div>
      </>}
    </section>
  );
}
