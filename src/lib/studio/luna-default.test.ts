import {afterEach,expect,it,vi} from "vitest";
import {contributeLuna,lunaEnabled} from "./luna-server";
afterEach(()=>vi.unstubAllEnvs());
it("does not call providers or load research even when a key exists, unless Luna is explicitly enabled",async()=>{
 vi.stubEnv("RADAR_PRIVATE_SITE_ENABLED","true");vi.stubEnv("OPENAI_API_KEY","fixture");vi.stubEnv("RADAR_LUNA_ENABLED",undefined);
 const news=vi.fn();
 expect(lunaEnabled()).toBe(false);expect(await contributeLuna(news)).toMatchObject({status:"disabled"});expect(news).not.toHaveBeenCalled();
 vi.stubEnv("RADAR_LUNA_ENABLED","false");expect(lunaEnabled()).toBe(false);
});
