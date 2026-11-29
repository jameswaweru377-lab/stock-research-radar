import {describe,it,expect} from 'vitest';
import {readProviderUsage} from './luna-usage';
describe('provider token accounting',()=>{
 it('records actual input and output including incomplete responses',()=>{expect(readProviderUsage({status:'incomplete',usage:{input_tokens:330,output_tokens:500,total_tokens:830}})).toEqual({input:330,output:500});});
 it('never invents missing or inconsistent counts',()=>{for(const raw of [{},{usage:{input_tokens:3,output_tokens:4,total_tokens:8}},{usage:{input_tokens:-1,output_tokens:4}},{usage:{input_tokens:1.5,output_tokens:4}}])expect(readProviderUsage(raw)).toBeNull();});
 it('accepts valid counts even when total is omitted',()=>expect(readProviderUsage({usage:{input_tokens:3,output_tokens:4}})).toEqual({input:3,output:4}));
});
