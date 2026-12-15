import {describe,expect,it} from "vitest";
import {moveShape} from "./move-shape";
describe("moveShape",()=>{
 it("labels steady, faded, spike and choppy moves",()=>{
  expect(moveShape({label:"Steady",biggestBarShare:0.2,giveback:0.1}).kind).toBe("steady");
  expect(moveShape({label:"Faded",biggestBarShare:0.9,giveback:0.6}).kind).toBe("faded");
  expect(moveShape({label:"Choppy",biggestBarShare:0.8,giveback:0.2}).kind).toBe("spike");
  expect(moveShape({label:"Choppy",biggestBarShare:0.3,giveback:0.2}).kind).toBe("choppy");
 });
});
