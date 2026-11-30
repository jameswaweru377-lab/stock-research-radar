import type {SecFilingContentEvidence} from "./filing-content";
import type {HistoricalManifest,OlderFilingsEvidence,HistoricalStatementsEvidence} from "./historical-research";
import type {InsiderFilingEvidence} from "./insider-filing";
export const secResearchGroups=["annual","insiders","manifest","archive","statements"] as const;
export type SecResearchGroup=typeof secResearchGroups[number];
export const validSecResearchGroup=(v:unknown):v is SecResearchGroup=>typeof v==="string"&&(secResearchGroups as readonly string[]).includes(v);
export type OwnerSecResearchEvidence=
 |{group:"annual";symbol:string;status:"ok"|"partial"|"unavailable";reason:string;annual:SecFilingContentEvidence}
 |{group:"insiders";symbol:string;status:"ok"|"partial"|"unavailable";reason:string;filings:InsiderFilingEvidence[]}
 |{group:"manifest";symbol:string;status:"ok"|"partial"|"unavailable";reason:string;manifest:HistoricalManifest}
 |{group:"archive";symbol:string;status:"ok"|"partial"|"unavailable";reason:string;archive:OlderFilingsEvidence}
 |{group:"statements";symbol:string;status:"ok"|"partial"|"unavailable";reason:string;statements:HistoricalStatementsEvidence}
 |{group:SecResearchGroup;symbol:string;status:"unavailable"|"disabled";reason:string};
