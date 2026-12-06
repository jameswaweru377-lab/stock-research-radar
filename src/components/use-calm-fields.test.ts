import {describe,it,expect} from "vitest";
import {mergeCalmFields} from "./use-calm-fields";
import {priceTick} from "./calm-price";
describe("calm quote display",()=>{
 it("retains known values through absent readings",()=>{const old={price:100,bid:99,ask:101};expect(mergeCalmFields<{price?:number;bid?:number;ask?:number}>(old,{price:undefined,bid:undefined,ask:undefined})).toBe(old);});
 it("updates changed fields only and preserves identity when unchanged",()=>{const old={price:100,bid:99};const next=mergeCalmFields<{price?:number;bid?:number}>(old,{price:101,bid:undefined});expect(next).toEqual({price:101,bid:99});expect(mergeCalmFields(next,{price:101,bid:99})).toBe(next);});
 it("uses a display tick",()=>{expect(priceTick(100)).toBe(.01);expect(priceTick(.1)).toBe(.000001);});
});
