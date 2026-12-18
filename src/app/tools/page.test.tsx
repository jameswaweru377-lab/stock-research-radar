import { expect,it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import ToolsPage from "./page";
import { workspaceGroups } from "../../lib/studio/workspace-navigation";

it("restores every existing workspace link through the research tools directory",async()=>{
 const markup=renderToStaticMarkup(await ToolsPage());
 for(const group of workspaceGroups)for(const [href] of group.links)expect(markup).toContain('href="'+href+'"');
 for(const href of ["/screener","/strategy-lab","/reports","/nightly","/data-coverage","/methodology","/track-record"])expect(markup).toContain('href="'+href+'"');
});
