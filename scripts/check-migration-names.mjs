import {readdirSync} from "node:fs";
import {pathToFileURL} from "node:url";
// Existing published migrations are immutable. Grandfather only these known legacy names/pairs.
const unnumbered=new Set(["foreign_issuer_disclosures.sql","historical_company_events.sql","issuer_screen_slots.sql","licensed_analyst_intake.sql","market_wide_issuer_screen.sql","research_workflow_coordination.sql"]);
const legacyDuplicates={
 "0012":["0012_historical_evidence.sql","0012_luna_event_budget.sql"],
 "0014":["0014_luna_provider_token_accounting.sql","0014_recurring_sec_archive.sql"],
};
export function migrationNameErrors(files){
 const errors=[],groups=new Map();
 for(const file of files.filter(f=>f.endsWith(".sql"))){
  const match=/^(\d{4})_[a-z0-9_]+\.sql$/.exec(file);
  if(!match){if(!unnumbered.has(file))errors.push("Unnumbered or invalid migration: "+file);continue;}
  const prefix=match[1],group=groups.get(prefix)??[];group.push(file);groups.set(prefix,group);
 }
 for(const [prefix,group] of groups)if(group.length>1){
  const allowed=legacyDuplicates[prefix]??[];
  if(group.length!==allowed.length||group.some(file=>!allowed.includes(file)))errors.push("Duplicate migration prefix "+prefix+": "+group.join(", "));
 }
 return errors;
}
if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
 const errors=migrationNameErrors(readdirSync(new URL("../drizzle/",import.meta.url)));
 if(errors.length){console.error(errors.join("\n"));process.exitCode=1;}
 else console.log("Migration filenames checked; historical exceptions retained.");
}
