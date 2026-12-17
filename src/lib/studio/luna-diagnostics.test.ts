import {describe,it,expect,vi} from 'vitest';
import {checkModel,providerFailure} from './luna-diagnostics';
describe('Luna no-inference diagnostics',()=>{
 it('classifies provider failures without exposing body',()=>{
 expect([401,403,404,429,400,500].map(providerFailure)).toEqual(['invalid-key','permission-denied','model-not-found','rate-or-quota-limit','request-rejected','provider-error']);
 });
 it('checks only model metadata, not inference',async()=>{
 const request=vi.fn(async()=>new Response(JSON.stringify({id:'gpt-6-luna'})));
 expect(await checkModel('test',request as typeof fetch)).toBe('model-accessible');
 expect(request).toHaveBeenCalledTimes(1);
 expect(request).toHaveBeenCalledWith('https://api.openai.com/v1/models/gpt-6-luna',expect.objectContaining({method:'GET',redirect:'manual'}));
 });
 it('does not disclose provider errors',async()=>{
 expect(await checkModel('test',async()=>new Response('sensitive',{status:401}))).toBe('invalid-key');
 expect(await checkModel('test',async()=>{throw Error('sensitive')})).toBe('network-or-response-error');
 });
});
