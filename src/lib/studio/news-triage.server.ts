import {getCloudflareContext} from '@opennextjs/cloudflare';
import type {AiBinding} from './news-triage';

/** The Workers AI binding, or undefined off Cloudflare or when RADAR_AI_TRIAGE_ENABLED=false. */
export function triageBinding():AiBinding|undefined{
 if(process.env.RADAR_AI_TRIAGE_ENABLED==='false')return undefined;
 try{const ai=(getCloudflareContext().env as unknown as {AI?:AiBinding}).AI;return ai&&typeof ai.run==='function'?ai:undefined;}catch{return undefined;}
}
