import {describe,it,expect} from "vitest";
import {placeLabels,textWidth} from "./label-layout";
describe("chart label layout",()=>{
 it("keeps the first label and drops ones that overlap it",()=>{
  const shown=placeLabels([{key:"a",x:100,y:50,width:30},{key:"b",x:110,y:52,width:30},{key:"c",x:200,y:50,width:30},{key:"d",x:100,y:80,width:30}]);
  expect([...shown]).toEqual(["a","c","d"]);
 });
 it("estimates text width from length and size",()=>{
  expect(textWidth("CHoCH",10)).toBe(29);
 });
});
