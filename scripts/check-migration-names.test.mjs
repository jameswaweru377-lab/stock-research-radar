import {expect,it} from "vitest";
import {readdirSync} from "node:fs";
import {migrationNameErrors} from "./check-migration-names.mjs";
const files=readdirSync(new URL("../drizzle/",import.meta.url));
const last=Math.max(...files.flatMap(file=>{const match=/^(\d{4})_.*\.sql$/.exec(file);return match?[Number(match[1])]:[];}));
const prefix=n=>String(n).padStart(4,"0");
const next=prefix(last+1);
it("accepts all historical filenames unchanged and a fresh numbered migration",()=>{
 expect(migrationNameErrors([...files,`${next}_example.sql`])).toEqual([]);
});
it("rejects new duplicate prefixes including additions to legacy exceptions and new unnumbered files",()=>{
 for(const bad of ["0012_new.sql","0014_new.sql",`${prefix(last)}_new.sql`,"new.sql"])expect(migrationNameErrors([...files,bad])).not.toEqual([]);
 expect(migrationNameErrors([...files,`${next}_one.sql`,`${next}_two.sql`])).not.toEqual([]);
});
