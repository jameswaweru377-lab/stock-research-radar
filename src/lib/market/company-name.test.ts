import {expect,it} from "vitest";
import {companyName} from "./company-name";
it("drops the share-type suffix but keeps share classes",()=>{
 expect(companyName("Sandisk Corporation - Common Stock When-Issued")).toBe("Sandisk Corporation");
 expect(companyName("NVIDIA Corporation - Common Stock")).toBe("NVIDIA Corporation");
 expect(companyName("Alphabet Inc. - Class A Common Stock")).toBe("Alphabet Inc. - Class A");
 expect(companyName("Common Stock")).toBe("Common Stock");
 expect(companyName("NVIDIA Corporation")).toBe("NVIDIA Corporation");
});
