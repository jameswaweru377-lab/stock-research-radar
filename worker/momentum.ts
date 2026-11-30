const radarPath = "/momentum-radar";
const scriptPath = "/edge-ui/momentum.v1.js";
const assetPath = "/edge-ui/momentum.v1.css";

declare const HTMLRewriter: {
  new(): {
    on(selector: string, handler: { element(element: { append(content: string, options: { html: boolean }): void }): void }): {
      transform(response: Response): Response;
    };
  };
};

const stages = [
  ["Unusual activity", "Price or volume moves outside its normal range."],
  ["Early momentum", "Short-term price acceleration and relative volume agree."],
  ["Confirmed breakout", "Price holds above relevant levels with sustained participation."],
  ["Overextended", "Volatility, RSI or distance from VWAP signals elevated risk."],
  ["Momentum reversal", "Momentum weakens or price loses an important intraday level."],
];
const filters = ["All signals", "Early momentum", "Breakouts", "Overextended", "Reversals"];
const metrics = [
  ["Price acceleration", "1m, 5m, 15m and 1h returns and changes in momentum."],
  ["Relative volume", "Current volume compared with the stock’s normal volume for the same time of day."],
  ["VWAP and trend", "Price position, VWAP reclaim or loss, and breakout persistence."],
  ["Volatility and liquidity", "ATR, liquidity, spread and abnormal gaps."],
  ["Momentum exhaustion", "RSI, extension from VWAP and fading volume."],
  ["Catalyst checks", "News, SEC filings, dilution, halts and corporate actions."],
];
const html = '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Momentum Radar | Stock Research Radar</title><link rel="stylesheet" href="' + assetPath + '"><script defer src="' + scriptPath + '"></script></head><body>' +
  '<a class="skip" href="#content">Skip to content</a><header><a class="brand" href="/">Stock Research Radar</a><nav aria-label="Main navigation"><a href="/">Overview</a><a href="/screener">Research</a><a href="/watchlist">Watchlist</a><a href="/portfolio">Paper portfolio</a><a href="/market-movers">Market Movers</a><a href="/momentum-radar" aria-current="page">Momentum Radar</a><a href="/my-investment">My Investment</a><a href="/reports">Reports</a></nav></header>' +
  '<main id="content"><h1>Momentum Radar</h1><p class="intro">Track early price acceleration and unusual trading activity across eligible US-listed stocks.</p>' +
  '<section><h2>Market-wide momentum scanner</h2><p class="status">Scanner connection pending</p><dl><div><dt>Universe</dt><dd>Eligible US listings</dd></div><div><dt>Alert timing</dt><dd>Early momentum</dd></div><div><dt>Risk profile</dt><dd>Balanced</dd></div><div><dt>Timeframes</dt><dd>1m · 5m · 15m · 1h</dd></div></dl></section>' +
  '<section><h2>Detected opportunities</h2><p>0 verified signals</p><div class="filters" role="group" aria-label="Momentum signal filters">' +
  filters.map((label, index) => '<button type="button" data-momentum-filter aria-pressed="' + (index === 0) + '">' + label + '</button>').join("") +
  '</div><div class="empty"><strong>Waiting for verified market signals</strong><p data-momentum-empty aria-live="polite">Live signal feed is not connected yet.</p></div></section>' +
  '<div class="columns"><section><h2>Signal lifecycle</h2><ol>' +
  stages.map(([name, detail]) => '<li><strong>' + name + '</strong><p>' + detail + '</p></li>').join("") +
  '</ol></section><section><h2>Scanner preferences</h2><p>Setup preview. Changes apply only to this page.</p><label class="check"><input type="checkbox" checked> Include small caps</label>' +
  '<label>Minimum share price<select><option>$1.00</option><option>$2.00</option><option>$5.00</option><option>$10.00</option></select></label>' +
  '<label>Minimum average daily dollar volume<select><option>$250,000</option><option selected>$500,000</option><option>$1 million</option><option>$5 million</option></select></label>' +
  '<label class="check"><input type="checkbox" disabled> Browser notifications</label><p>Push subscription setup pending.</p></section></div>' +
  '<section><h2>What each signal measures</h2><dl>' +
  metrics.map(([name, detail]) => '<div><dt>' + name + '</dt><dd>' + detail + '</dd></div>').join("") +
  '</dl></section></main></body></html>';

const css = `
:root{color-scheme:light dark;--background:light-dark(#f3f6fa,#0c1019);--surface:light-dark(#fff,#141b28);--ink:light-dark(#172438,#eef3fb);--muted:light-dark(#526381,#a5b4ca);--line:light-dark(#d9e1ec,#2b374d);--accent:light-dark(#1751ab,#99beff)}
:root[data-theme=light]{color-scheme:light}
:root[data-theme=dark]{color-scheme:dark}
*{box-sizing:border-box}
body{margin:0;background:var(--background);color:var(--ink);font:15px/1.5 system-ui,sans-serif}
a{color:var(--accent)}
a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible{outline:2px solid var(--accent);outline-offset:3px}
.skip{position:absolute;top:-100px}
.skip:focus{top:0}
header{display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center;padding:14px max(16px,calc((100% - 1140px)/2));background:var(--surface);border-bottom:1px solid var(--line)}
.brand{font-weight:750;color:var(--ink);text-decoration:none}
nav,.filters{display:flex;flex-wrap:wrap;gap:6px}
nav a,.filters button{padding:6px 9px;border-radius:6px;text-decoration:none;font-size:.9rem}
nav a[aria-current],button[aria-pressed=true]{background:var(--accent);color:var(--surface)}
main{max-width:1172px;padding:24px 16px 36px;margin:auto}
h1,h2,p,dl,ol{margin:0}
h1{font-size:clamp(1.6rem,4vw,2.1rem);line-height:1.2}
h2{font-size:1.08rem}
p{color:var(--muted)}
.intro{margin:.4rem 0 1rem}
section{background:var(--surface);border:1px solid var(--line);border-radius:12px;padding:16px;margin-bottom:14px}
.status{color:var(--accent);margin:.25rem 0 .6rem}
dl{display:grid;grid-template-columns:repeat(auto-fit,minmax(135px,1fr));gap:12px;margin-top:10px}
dt{font-weight:650}
dd{margin:0;color:var(--muted)}
.filters{margin:10px 0}
.filters button,select{border:1px solid var(--line);background:var(--background);color:var(--ink);font:inherit;padding:6px 8px;border-radius:6px}
.empty{padding:24px 10px;text-align:center;border-top:1px solid var(--line)}
.columns{display:grid;grid-template-columns:1.2fr 1fr;gap:14px}
ol{padding-left:1.5rem}
li,label{margin-top:10px}
label{display:block}
select{display:block;width:100%;margin-top:3px}
.check{display:flex;align-items:center;gap:8px}
@media(max-width:650px){.columns{grid-template-columns:1fr;gap:0}
}
`;

const script = `
(() => {
  const filters = document.querySelectorAll("[data-momentum-filter]");
  const empty = document.querySelector("[data-momentum-empty]");
  if (empty) {
    try {
      const theme = localStorage.getItem("radar.theme");
      if (theme === "light" || theme === "dark") document.documentElement.dataset.theme = theme;
    } catch { /* Theme storage is optional. */ }
    for (const button of filters) {
      button.addEventListener("click", () => {
        for (const item of filters) item.setAttribute("aria-pressed", String(item === button));
        empty.textContent = button === filters[0]
          ? "Live signal feed is not connected yet."
          : "This filter will show verified signals once the live scanner is connected.";
      });
    }
    return;
  }

  function addLinks() {
    for (const nav of document.querySelectorAll("nav")) {
      const link = nav.querySelector('a[href="/market-movers"]');
      if (!link || nav.querySelector('a[href="/momentum-radar"]')) continue;
      const entry = link.cloneNode(false);
      entry.setAttribute("href", "/momentum-radar");
      entry.removeAttribute("aria-current");
      entry.removeAttribute("data-active");
      entry.textContent = "Momentum Radar";
      link.after(entry);
    }
  }

  const observer = new MutationObserver(addLinks);
  addLinks();
  observer.observe(document.body, {childList: true, subtree: true});
})();
`;

const noStore = "private, no-store, max-age=0";
const contentSecurity = "default-src 'none'; style-src 'self'; script-src 'self'; img-src 'self'; base-uri 'none'; frame-ancestors 'none'; form-action 'none'";

export function serveMomentumAsset(request: Request, pathname: string) {
  if (!["GET", "HEAD"].includes(request.method)) return;
  const value = pathname === scriptPath ? [script, "text/javascript"] : pathname === assetPath ? [css, "text/css"] : undefined;
  if (value) return new Response(request.method === "HEAD" ? null : value[0], {
    headers: {"Content-Type": value[1] + "; charset=utf-8", "Cache-Control": "public, max-age=3600", "X-Content-Type-Options": "nosniff"},
  });
}

export function isMomentumPage(pathname: string) {
  return pathname === radarPath || pathname === radarPath + "/";
}

export async function serveMomentumPage(
  request: Request,
  upstream: (url: string, init: RequestInit) => Promise<Response>,
  accountUrl: string,
  cookies: string,
) {
  const headers = new Headers({
    "Cache-Control": noStore, "Content-Type": "text/html; charset=utf-8",
    "Content-Security-Policy": contentSecurity, "X-Content-Type-Options": "nosniff",
    "Referrer-Policy": "no-referrer", "X-Radar-Origin": "cloudflare",
  });
  const reply = (status: number, body: string | null = null) =>
    new Response(request.method === "HEAD" ? null : body, {status, headers});
  const signIn = () => {
    headers.set("Location", new URL("/login", request.url).href);
    return reply(307);
  };
  if (!cookies) return signIn();
  try {
    const account = await upstream(accountUrl, {
      method: "GET", headers: {Accept: "application/json", Cookie: cookies},
      redirect: "manual", cache: "no-store", signal: AbortSignal.timeout(8000),
    });
    for (const cookie of account.headers.getSetCookie()) {
      if (/^__Host-radar-(?:access|refresh)=/.test(cookie) && !/;\s*domain\s*=/i.test(cookie)) headers.append("Set-Cookie", cookie);
    }
    if (account.status === 401 || account.status === 403) {
      await account.body?.cancel();
      return signIn();
    }
    if (account.ok) {
      const session = await account.json() as {configured?: boolean; account?: {id?: string} | null};
      if (session.configured && session.account?.id) return reply(200, html);
      if (session.configured && session.account === null) return signIn();
    } else await account.body?.cancel();
  } catch { /* Preserve the existing authentication boundary on errors. */ }
  return reply(503, "<!doctype html><title>Momentum Radar</title><h1>Account verification is temporarily unavailable</h1><p>Reload to try again.</p>");
}

export function addMomentumNavigation(response: Response) {
  if (typeof HTMLRewriter === "undefined" || response.status !== 200 ||
      !response.headers.get("Content-Type")?.startsWith("text/html") || !response.body) return response;
  return new HTMLRewriter().on("head", {
    element(head) {
      head.append('<script defer src="' + scriptPath + '"></script>', {html: true});
    },
  }).transform(response);
}
