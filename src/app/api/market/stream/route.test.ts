import {describe,it,expect,vi} from "vitest";
import {GET} from "./route";
describe("retired market stream",()=>{it("never opens a direct Alpaca socket",async()=>{const ws=vi.fn();vi.stubGlobal("WebSocket",ws);try{expect(GET().status).toBe(410);expect(ws).not.toHaveBeenCalled()}finally{vi.unstubAllGlobals()}})});
