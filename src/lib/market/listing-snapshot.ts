import type {MarketContext} from "../facts";
import type {MarketListing,ListingSort} from "./listing-browser";
import type {ScreenerTrendKey} from "../studio/market-table-metrics";
import type {ScreenRow} from "../studio/market-screener";
export type SnapshotRow=MarketListing & {screen:ScreenRow};
export type MarketBreadth={session:string;advancing:number;declining:number;unchanged:number};
export type SnapshotMeta={breadth?:MarketBreadth;version:1;marketContext?:MarketContext;sectors?:string[];session:string;generatedAt:string;total:number;covered:number;requests:number;source:string;benchmarkReturn:number|null;financialAvailable:boolean;exchanges:string[]};
export type SnapshotPage=SnapshotMeta & {rows:MarketListing[];page:number;pages:number;matches:number;sort?:ListingSort};
export type TrendCoverage={status:"pending"|"ready";total:number;processed:number;available:Partial<Record<ScreenerTrendKey,number>>;anchors?:Record<ScreenerTrendKey,string>};
export type SnapshotScreen=SnapshotMeta & {trendCoverage?:TrendCoverage;fundamentalsSource?:string;fundamentalsFetchedAt?:string;fundamentalsWithheld?:number;table:{rows:ScreenRow[];total:number;page:number;pages:number;sort:import("../studio/market-screener").ColumnKey|"symbol";asc:boolean}};

/** Lightweight issuer identity and completed quote from the same published generation. */
export type SnapshotSymbolRow=MarketListing & {cik?:string;monthReturn?:number|null};
/** peerBasis says how peers were picked: same SEC industry code, or the broad sector when too few share it. */
export type SnapshotLookup=SnapshotMeta & {lookupVersion:2;rows:SnapshotSymbolRow[];peers?:SnapshotSymbolRow[];peerBasis?:"industry"|"sector";peerIndustry?:string;portfolioEvidence?:import("../portfolio-snowflake").SnowflakeEvidence};

/** Classified ETFs only; no corporate quality score. */
export type EtfSnapshotPage=SnapshotPage & {etfVersion:1;etfTotal:number;/** Leveraged, inverse or barely traded funds left out; absent when all are shown. */etfHidden?:number};
