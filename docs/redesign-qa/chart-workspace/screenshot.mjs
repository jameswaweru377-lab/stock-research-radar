import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { chromium } from "playwright";

const output = process.env.RADAR_CHART_SCREENSHOTS ?? "chart-workspace-screenshots";
const base = process.env.RADAR_CHART_QA_URL ?? "http://127.0.0.1:3129";
const before = process.env.RADAR_CHART_QA_BEFORE;
const fixedNow = new Date("2026-12-09T18:00:18Z");
const panels = ["Watchlist", "Details", "Before you buy", "Stock Copilot", "Performance"];
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE,
  args: ["--no-sandbox"],
});
await mkdir(output, { recursive: true });

function fixtureBars(interval) {
  const step = interval === "5m" ? 300_000 : 60_000;
  const boundary = Math.floor(+fixedNow / step) * step;
  return Array.from({ length: 90 }, (_, index) => {
    const open = 100 + index * 0.12 + Math.sin(index / 4) * 1.4;
    const close = open + Math.sin(index * 4) * 0.7;
    return { timestamp: new Date(boundary - (90 - index) * step).toISOString(),
      open, close, high: Math.max(open, close) + 0.25, low: Math.min(open, close) - 0.25,
      volume: 1000 + index * 37 % 1600 };
  });
}

async function setup(page) {
  let sockets = 0;
  let stockFetches = 0;
  let stockSocket;
  const watched=new Map(["MSFT","AAPL","AMD","META","TSLA","IBM","INTC","ORCL","MU","AMZN","GOOG","SPY"].map(symbol=>[symbol,"normal"]));
  let watchWrites=0;
  await page.clock.setFixedTime(fixedNow);
  await page.routeWebSocket("wss://chart-fixture.invalid/**", socket => {
    sockets++;
    stockSocket = socket;
    socket.send(JSON.stringify({ type: "trade", data: { p: 112.1, s: 1, t: fixedNow.toISOString() } }));
  });
  await page.route("**/api/**", route => {
    const url = new URL(route.request().url());
    const interval = url.searchParams.get("interval");
    const source = "Synthetic fixture";
    const bars = fixtureBars(interval);

    switch (url.pathname) {
      case "/api/account":
        if(route.request().method()==="POST"){
          const body=route.request().postDataJSON();
          assert.equal(body.accountId,"chart-fixture");watchWrites++;
          if(body.action==="watchlist-set-category"&&["normal","volatile"].includes(body.category))watched.set(body.symbol,body.category);
          else if(body.action==="watchlist-remove")watched.delete(body.symbol);
          else throw new Error("Unexpected watchlist fixture mutation");
        }
        return route.fulfill({ json: { accountId: "chart-fixture", symbols: [...watched.keys()], volatileSymbols: [...watched].filter(([,category])=>category==="volatile").map(([symbol])=>symbol) } });
      case "/api/market/chart":
        stockFetches++;
        return route.fulfill({ json: { status: "ok", bars, source, feed: "sip+iex", sessionDate: "2026-12-09" } });
      case "/api/market/stream-ticket":
        return route.fulfill({ json: { ticket: "fixture", url: "wss://chart-fixture.invalid/stock" } });
      default:
        return route.fulfill({ status: 503, json: { status: "unavailable", source } });
    }
  });
  await page.addInitScript(() => {
    document.addEventListener("DOMContentLoaded", () => {
      const label = document.createElement("div");
      label.textContent = "SYNTHETIC QA FIXTURE";
      label.style.cssText = "position:fixed;bottom:40px;left:9px;z-index:1000;pointer-events:none;background:#191919;color:white;padding:4px 7px;font:11px sans-serif";
      document.body.append(label);
    });
  });
  return { get sockets() { return sockets; }, get stockFetches() { return stockFetches; }, get watchWrites() { return watchWrites; }, watched,
    trade(price) {
      assert.ok(stockSocket);
      stockSocket.send(JSON.stringify({ type: "trade", data: { p: price, s: 2, t: new Date(+fixedNow + 1000).toISOString() } }));
    },
  };
}

try {
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport, hasTouch: viewport.width < 600 });
    const fixture = await setup(page);
    const stem = viewport.width + "x" + viewport.height;
    const capture = name => page.screenshot({ path: output + "/" + stem + "-" + name + ".png" });
    if (before) {
      await page.goto(before + "/chart/NVDA");
      await page.locator(".radar-chart-svg").waitFor();
      await capture("before");
    }
    const pageErrors = [], apiLog = [];
    page.on("request", request => { if (request.url().includes("/api/")) apiLog.push("> " + new URL(request.url()).pathname + new URL(request.url()).search.slice(0, 60)); });
    page.on("requestfinished", request => { if (request.url().includes("/api/")) apiLog.push("< " + new URL(request.url()).pathname); });
    const pending = new Set();
    page.on("request", request => pending.add(request.url()));
    page.on("requestfinished", request => pending.delete(request.url()));
    page.on("requestfailed", request => pending.delete(request.url()));
    page.on("pageerror", error => pageErrors.push(String(error)));
    page.on("console", message => { if (message.type() === "error" || message.type() === "warning") pageErrors.push(message.type() + ": " + message.text().slice(0, 300)); });
    page.on("requestfailed", request => pageErrors.push("failed " + request.url().slice(0, 160) + " " + request.failure()?.errorText));
    page.on("response", response => { if (response.status() >= 400 && !response.url().includes("/api/")) pageErrors.push(response.status() + " " + response.url().slice(0, 160)); });
    await page.goto(base + "/chart/NVDA");
    await page.getByRole("img", { name: /NVDA candles price chart/ }).waitFor().catch(async error => {
      const state = await page.evaluate(() => ({
        images: [...document.querySelectorAll("[role=img]")].map(node => node.getAttribute("aria-label")),
        svg: document.querySelectorAll(".radar-chart-svg").length,
        now: new Date().toISOString(),
        empty: document.querySelector(".radar-chart-empty")?.outerHTML.slice(0, 200) ?? null,
        plot: document.querySelector(".radar-chart-plot")?.getBoundingClientRect().toJSON() ?? null,
        text: document.body.innerText.slice(0, 600),
      }));
      console.error("QA DEBUG", viewport.width, JSON.stringify(state), JSON.stringify(pageErrors.slice(0, 25)), JSON.stringify(apiLog.slice(0, 40)), "PENDING", JSON.stringify([...pending].map(u => u.slice(0, 140)).slice(0, 20)));
      await capture("failure");
      throw error;
    });
    assert.equal(await page.getByLabel("Main navigation", { exact: true }).count(), 0);
    assert.equal(await page.locator("#chart-side-panel").count(), 0);
    assert.deepEqual(await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.scrollHeight]), [viewport.width, viewport.height]);
    if(viewport.width>=1101){
      await page.getByRole("navigation",{name:"Workspace destinations"}).waitFor();
      const header=page.getByRole("region",{name:"Instrument quote summary"});
      await header.waitFor();
      assert.ok(await header.getByText("Last Close",{exact:true}).isVisible());
      const addWatch=page.getByRole("button",{name:"Add NVDA to watchlist"});
      assert.ok(await addWatch.isVisible());
      await addWatch.click();
      const watchDialog=page.getByRole("dialog",{name:"Watch NVDA?"});
      await watchDialog.waitFor();
      assert.ok(await watchDialog.getByRole("button",{name:/^Normal/}).isVisible());
      assert.ok(await watchDialog.getByRole("button",{name:/^Volatile/}).isVisible());
      const chooserBounds=await watchDialog.boundingBox();assert.ok(chooserBounds.x>=0&&chooserBounds.y>=0&&chooserBounds.x+chooserBounds.width<=viewport.width&&chooserBounds.y+chooserBounds.height<=viewport.height);
      await capture("watchlist-chooser");
      await watchDialog.getByRole("button",{name:"Cancel",exact:true}).click();
      await watchDialog.waitFor({state:"hidden"});assert.equal(fixture.watchWrites,0);
      await addWatch.click();await watchDialog.getByRole("button",{name:/^Volatile/}).click();
      const manageWatch=page.getByRole("button",{name:"Remove NVDA from watchlist"});
      await manageWatch.waitFor();assert.equal(fixture.watched.get("NVDA"),"volatile");
      await manageWatch.click();
      const manageDialog=page.getByRole("dialog",{name:"Manage NVDA"});
      await manageDialog.waitFor();assert.equal(await manageDialog.getByRole("button",{name:/^Volatile/}).getAttribute("data-current"),"true");
      await capture("watchlist-chooser-current");
      await Promise.all([page.waitForResponse(response=>response.url().endsWith("/api/account")&&response.request().method()==="POST"),manageDialog.getByRole("button",{name:/^Normal/}).click()]);
      await manageDialog.waitFor({state:"hidden"});
      assert.equal(fixture.watched.get("NVDA"),"normal");
      await manageWatch.click();await manageDialog.getByRole("button",{name:"Remove from watchlist",exact:true}).click();
      await addWatch.waitFor();assert.equal(fixture.watched.has("NVDA"),false);
      assert.equal(fixture.watchWrites,3);
      const chartBounds=await page.locator(".radar-chart-plot").first().boundingBox();
      assert.ok(chartBounds.width>viewport.width*.75&&chartBounds.height>viewport.height*.5,"Chart must remain the dominant workspace");
      const drawings=page.getByLabel("Drawing tools menu");
      await drawings.click();await page.getByRole("button",{name:/Select .*trend/i}).click();
      assert.equal(await drawings.evaluate(el=>el.closest("details").open),false);
      await page.getByRole("button",{name:"Pan / crosshair",exact:true}).click();
    }
    assert.equal(await page.getByRole("button",{name:"Paper trading",exact:true}).count(),0);
    if(viewport.width>=1101){const g=await page.locator(".radar-chart-command-leading").evaluate(el=>{const children=[...el.children].filter(e=>e.getBoundingClientRect().width>0);return {width:el.getBoundingClientRect().width,used:children.at(-1).getBoundingClientRect().right-children[0].getBoundingClientRect().left};});assert.ok(g.used>=g.width*.95,"Toolbar must span its available width: "+JSON.stringify(g));}
    await capture("default");
    if (viewport.width > 600) {
      const fullscreen = page.getByRole("button", { name: "Toggle browser fullscreen" });
      await fullscreen.click();
      await page.waitForFunction(() => document.fullscreenElement?.classList.contains("radar-chart-panel"));
      await fullscreen.click();
      await page.waitForFunction(() => document.fullscreenElement === null);
    }

    await page.getByRole("button", { name: "Alert", exact: true }).click();
    const alert = page.getByRole("dialog", { name: "Create price alert" });
    await alert.getByRole("button", { name: "Close alert editor" }).click();
    assert.equal(await alert.count(), 0);

    const plot = page.locator(".radar-chart-plot").first();
    const width = (await plot.boundingBox()).width;
    const initialSockets = fixture.sockets;
    const initialFetches = fixture.stockFetches;
    assert.ok(initialSockets > 0, "Expected a connected mock WebSocket");
    const panelRail = page.getByRole("navigation", { name: "Chart panels" });
    const mobile = viewport.width < 600;
    if (mobile) assert.equal(await panelRail.getByRole("button").count(), 2);
    for (const [index, name] of panels.entries()) {
      const inMenu = mobile && index >= 2;
      if (inMenu) await page.getByLabel("More chart tools", { exact: true }).click();
      const button = (inMenu ? page.getByLabel("Research panels") : panelRail).getByRole("button", { name, exact: true });
      await button.click();
      const panel = page.getByRole("complementary", { name, exact: true });
      await panel.waitFor();
      assert.equal(await page.locator("#chart-side-panel").count(), 1);
      if (!inMenu) assert.equal(await button.getAttribute("aria-expanded"), "true");
      if (mobile) assert.equal((await plot.boundingBox()).width, width);
      else assert.ok((await plot.boundingBox()).width < width);
      if(name==="Watchlist"){const rows=panel.locator("a.radar-panel-watch-row");await rows.first().waitFor();assert.equal(await rows.count(),10);await panel.getByRole("button",{name:"Next watchlist page"}).click();assert.equal(await rows.count(),2);await panel.getByRole("button",{name:"Previous watchlist page"}).click();assert.equal(await rows.count(),10);}
      if(name==="Details")await panel.getByRole("heading",{name:"Quote data"}).waitFor();
      await capture(name.toLowerCase().replaceAll(" ", "-"));
    }
    await page.getByRole("button", { name: "Close panel", exact: true }).click();
    assert.equal(await page.locator("#chart-side-panel").count(), 0);
    assert.equal((await plot.boundingBox()).width, width);
    assert.equal(fixture.sockets, initialSockets);
    assert.equal(fixture.stockFetches, initialFetches);
    fixture.trade(115.7);
    await page.getByText("115.70", { exact: true }).first().waitFor();

    if (mobile) {
      const svg = page.getByRole("img", { name: /NVDA candles price chart/ });
      await svg.press("+");
      await svg.press("ArrowLeft");
      const latest = page.getByRole("button", { name: "Scroll to latest" });
      await latest.waitFor();
      const bounds = await svg.boundingBox();
      const cdp = await page.context().newCDPSession(page);
      for (let i = 0; i < 2; i++) {
        await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{x: bounds.x + 90, y: bounds.y + 300}] });
        await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      }
      await latest.waitFor({ state: "hidden" });
    }

    const timeframe = page.getByRole("button", { name: "Timeframe: 1 minute" });
    assert.equal(await timeframe.innerText(), "1m");
    await timeframe.click();
    assert.equal(await page.getByRole("menu", { name: "Timeframe" }).evaluate(menu => getComputedStyle(menu).scrollbarWidth), "thin");
    await capture("timeframe");
    await page.getByRole("menuitemradio", { name: "5 minutes", exact: true }).click();
    await page.getByRole("button", { name: "Timeframe: 5 minutes" }).click();
    await page.keyboard.press("Escape");
    assert.equal(await page.getByRole("menu", { name: "Timeframe" }).count(), 0);

    const candles = page.getByRole("button", { name: "Chart type: Candles" });
    assert.equal(await candles.innerText(), "");
    await candles.click();
    await capture("chart-type");
    await page.getByRole("menuitemradio", { name: "Line", exact: true }).click();
    await page.getByRole("img", { name: /NVDA line price chart/ }).waitFor();

    await page.getByRole("button", { name: "Indicators", exact: true }).click();
    const dialog = page.getByRole("dialog", { name: "Indicators" });
    await capture("indicators");
    const heat = dialog.getByRole("switch", { name: /Heat/ });
    await heat.click();
    assert.equal(await heat.getAttribute("aria-checked"), "true");
    await page.keyboard.press("Escape");
    assert.equal(await dialog.count(), 0);
    assert.equal(await plot.getAttribute("data-panels"), "1");

    await page.getByRole("button", { name: "Watchlist", exact: true }).click();
    await page.getByRole("link", { name: /^MSFT/ }).click();
    await page.waitForURL("**/chart/MSFT");
    await page.getByRole("img", { name: /MSFT line price chart/ }).waitFor();
    await page.getByRole("link", { name: "Exit chart" }).click();
    await page.waitForURL("**/stocks/MSFT");

    await page.goto(base + "/chart/SNES");
    await page.getByRole("img", { name: /SNES line price chart/ }).waitFor();
    await page.getByRole("button", { name: "Chart type: Line" }).click();
    await page.getByRole("menuitemradio", { name: "Candles", exact: true }).click();
    await page.getByRole("img", { name: /SNES candles price chart/ }).waitFor();
    await page.close();
    console.log(stem + " chart interaction checks passed");
  }
  // Every indicator and pattern layer on at once: the chart must draw without a page error.
  for (const viewport of [{ width: 1366, height: 768 }, { width: 390, height: 844 }]) {
    const page = await browser.newPage({ viewport, hasTouch: viewport.width < 600 });
    const errors = [];
    page.on("pageerror", error => errors.push(String(error)));
    await setup(page);
    await page.addInitScript(() => localStorage.setItem("radar.chart.preferences.v1", JSON.stringify({
      mode: "candles", volume: true,
      indicators: ["sma20", "ema20", "ema50", "bollinger", "rsi", "macd", "smc", "hunt", "patterns", "htfcisd"],
    })));
    await page.goto(base + "/chart/NVDA");
    await page.getByRole("img", { name: /NVDA candles price chart/ }).waitFor();
    await page.waitForTimeout(1000);
    assert.deepEqual(errors, []);
    assert.equal(await page.getByText("Research could not load").count(), 0);
    await page.screenshot({ path: output + "/" + viewport.width + "x" + viewport.height + "-all-indicators.png" });
    await page.close();
    console.log(viewport.width + "x" + viewport.height + " all-indicators check passed");
  }
} finally {
  await browser.close();
}
