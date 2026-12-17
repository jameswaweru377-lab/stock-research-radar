import { describe, expect, it, vi } from 'vitest';
import { createSharedSecLimiter, sharedSecLimiterConfigured } from './shared-limiter';
const env={SUPABASE_URL:'https://abcdefghijklmnopqrst.supabase.co',SUPABASE_PUBLISHABLE_KEY:'sb_publishable_example',RADAR_SEC_LIMIT_TOKEN:'x'.repeat(64)};
describe('shared SEC gate',()=>{
 it('requires a configured server-only token and canonical Supabase origin',()=>{expect(sharedSecLimiterConfigured(env)).toBe(true);expect(sharedSecLimiterConfigured({...env,SUPABASE_URL:'https://evil.example'})).toBe(false);expect(sharedSecLimiterConfigured({...env,RADAR_SEC_LIMIT_TOKEN:'short'})).toBe(false);});
 it('only calls the narrow fixed RPC, waits and reacquires before a grant',async()=>{const fetcher=vi.fn().mockResolvedValueOnce(new Response('40')).mockResolvedValueOnce(new Response('0'));const wait=vi.fn().mockResolvedValue(undefined);const result=await createSharedSecLimiter(env,fetcher,wait)();expect(result).toBeUndefined();expect(fetcher).toHaveBeenCalledTimes(2);expect(wait).toHaveBeenCalledWith(40);expect(fetcher.mock.calls[0][0]).toBe('https://abcdefghijklmnopqrst.supabase.co/rest/v1/rpc/radar_reserve_sec_slot');expect(fetcher.mock.calls[0][1].redirect).toBe('manual');});
 it('fails closed on denied tokens, malformed or excessive wait',async()=>{for(const body of ['null','-1','"oops"','99999']){const fetcher=vi.fn().mockResolvedValue(new Response(body));await expect(createSharedSecLimiter(env,fetcher)()).rejects.toThrow(/SEC shared/);}});
});
