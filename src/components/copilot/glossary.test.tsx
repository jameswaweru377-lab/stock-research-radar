import {expect,it} from "vitest";
import {renderToStaticMarkup} from "react-dom/server";
import {ChartGlossary,ChartTerm} from "./glossary";
import {glossary} from "../../lib/copilot/glossary";
it("provides plain terms and evidence labels with keyboard-accessible details",()=>{
 const html=renderToStaticMarkup(<ChartGlossary/>);
 for(const [term,[,evidence]] of Object.entries(glossary)){expect(html).toContain(term);expect(html).toContain(evidence);}
 expect(renderToStaticMarkup(<ChartTerm term="ATR"/>)).toContain('tabindex="0"');
});
