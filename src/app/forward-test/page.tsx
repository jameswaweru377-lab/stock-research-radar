import type {Metadata} from "next";
import {JobBadge} from "../../components/job-badge";
import {ForwardTest} from "../../components/forward-test";
import {MoversPanel} from "../../components/forward-movers";
import {CrossStockWalkForwardPanel} from "../../components/cross-stock-walk-forward-panel";
import {FORWARD_SYMBOLS} from "../../lib/market/forward-test";
export const metadata:Metadata={title:"Live paper test"};
// The signal strategies (EMA + RSI, candlesticks, SMC, combined) are checked on the same 25 stocks, in their own table below the live test.
export default function ForwardTestPage(){return <div className="d-stack"><p><JobBadge job="paper"/></p><ForwardTest/><p><JobBadge job="movers"/></p><MoversPanel/><CrossStockWalkForwardPanel symbols={FORWARD_SYMBOLS.join(", ")}/></div>;}
