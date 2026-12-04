"use client";
import { useState, type FormEvent } from "react";
import styles from "./radar-login.module.css";
export function RadarLogin(){
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");
  async function signIn(e:FormEvent<HTMLFormElement>){
    e.preventDefault();const form=e.currentTarget;const fields=new FormData(form);setBusy(true);setError("");
    try{const r=await fetch("/api/account",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"sign-in",email:fields.get("email"),password:fields.get("password")})});if(!r.ok)throw new Error();form.reset();window.location.replace("/");}
    catch{setError("Sign-in failed. Check your account details and try again.");setBusy(false);}
  }
  const reason=typeof window!=="undefined"?new URLSearchParams(window.location.search).get("error"):null;
  const authError:Record<string,string>={origin_rejected:"This sign-in address is not approved.",pkce_missing:"The sign-in session expired before Google returned. Please try again.",token_exchange_rejected:"Google approved sign-in, but Radar could not exchange the sign-in code.",token_exchange_unavailable:"Radar could not contact its authentication service. Please try again.",invalid_session:"The authentication service returned an invalid session.",owner_denied:"This Google account is not authorised for Radar.",owner_check_unavailable:"Radar could not verify your account. Please try again."};
  return <div className={styles.screen}><div className={styles.frame}>
    <section className={styles.hero}><div className={styles.brand}><span className={styles.mark}>▥</span> Stock Research Radar</div><div className={styles.heroContent}><p className={styles.kicker}>YOUR PRIVATE RESEARCH WORKSPACE</p><h1>Invest with<br/>clarity.</h1><p>Research markets, follow opportunities and track your actual investments in one place.</p><div className={styles.chart} aria-hidden="true"><svg viewBox="0 0 440 160" preserveAspectRatio="none"><path d="M0 130 H440 M0 90 H440 M0 50 H440" stroke="currentColor" opacity=".18" strokeDasharray="5 6"/><path d="M0 130 L40 114 80 122 120 83 160 98 200 62 240 75 280 39 320 58 360 25 400 35 440 8" fill="none" stroke="currentColor" strokeWidth="3" strokeLinejoin="round"/></svg><span>RESEARCH · PORTFOLIO · MARKET DATA</span></div></div><div className={styles.heroFoot}>Private access · Research only</div></section>
    <section className={styles.card}><p className={styles.kicker}>WELCOME BACK</p><h2>Sign in to Radar</h2><p className={styles.subtitle}>Access your personal market research and investments.</p>
      <a className={styles.google} href="/api/auth/google"><svg viewBox="0 0 48 48" width="22" height="22" aria-hidden="true"><path fill="#4285F4" d="M43.6 24.5c0-1.4-.1-2.8-.4-4.1H24v7.8h11a9.4 9.4 0 0 1-4.1 6.2v5.2h6.7c3.9-3.6 6-8.8 6-15.1z"/><path fill="#34A853" d="M24 44c5.4 0 10-1.8 13.4-4.4l-6.7-5.2c-1.8 1.2-4.1 2-6.7 2-5.2 0-9.6-3.5-11.2-8.2H6v5.4A20 20 0 0 0 24 44z"/><path fill="#FBBC05" d="M12.8 28.2a12 12 0 0 1 0-8.4v-5.4H6a20 20 0 0 0 0 19.2z"/><path fill="#EA4335" d="M24 11.6c2.9 0 5.5 1 7.5 2.9l5.9-5.9A19.3 19.3 0 0 0 24 4 20 20 0 0 0 6 14.4l6.8 5.4c1.6-4.7 6-8.2 11.2-8.2z"/></svg> Continue with Google</a>
      <details className={styles.fallback}><summary>Use email and password instead</summary><form onSubmit={signIn}><label>Email address<input type="email" name="email" required autoComplete="email"/></label><label>Password<input type="password" name="password" required autoComplete="current-password"/></label><button type="submit" disabled={busy}>{busy?"Signing in…":"Sign in"}</button></form></details>
      <p role="status" className={styles.error} suppressHydrationWarning>{error||(reason?(authError[reason]||"Google sign-in did not complete. Please try again."):"")}</p><p className={styles.privacy}>Only the authorized owner can access this workspace. Your session is remembered securely on this browser.</p>
    </section>
  </div></div>;
}
