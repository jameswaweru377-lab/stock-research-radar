import {expect,it} from "vitest";
import {readdirSync} from "node:fs";
import {migrationNameErrors} from "./check-migration-names.mjs";
const files=readdirSync(new URL("../drizzle/",import.meta.url));
it("accepts all historical filenames unchanged and a fresh numbered migration",()=>{
 expect(migrationNameErrors([...files,"0029_example.sql"])).toEqual([]);
});
it("rejects new duplicate prefixes including additions to legacy exceptions and new unnumbered files",()=>{
 for(const bad of ["0012_new.sql","0014_new.sql","0028_new.sql","new.sql"])expect(migrationNameErrors([...files,bad])).not.toEqual([]);
 expect(migrationNameErrors([...files,"0029_one.sql","0029_two.sql"])).not.toEqual([]);
});
