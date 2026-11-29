export type TokenPeriod={input:number;output:number;knownAttempts:number;unknownAttempts:number};
export function readProviderUsage(raw:unknown):{input:number;output:number}|null{
 if(!raw||typeof raw!=='object'||!('usage' in raw)||!raw.usage||typeof raw.usage!=='object')return null;
 const u=raw.usage as Record<string,unknown>,input=u.input_tokens,output=u.output_tokens;
 const valid=(n:unknown):n is number=>typeof n==='number'&&Number.isInteger(n)&&n>=0&&n<=2147483647;
 if(!valid(input)||!valid(output)||(u.total_tokens!==undefined&&u.total_tokens!==input+output))return null;
 return {input,output};
}
