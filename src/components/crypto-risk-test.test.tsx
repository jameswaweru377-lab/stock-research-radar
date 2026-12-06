import {renderToStaticMarkup} from "react-dom/server";
import {expect,it} from "vitest";
import {CryptoRiskTest} from "./crypto-risk-test";
it("renders a loading skeleton before the owner risk request resolves",()=>{
 const html=renderToStaticMarkup(<CryptoRiskTest symbol="BTC/USD" now={Date.now()}/>);
 expect(html).toContain("Loading…");expect(html).toContain('aria-busy="true"');expect(html).not.toContain("Unavailable");
});
