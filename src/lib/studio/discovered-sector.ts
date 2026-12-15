export function discoveredSector(sic:string):string|null {
  if(!/^\d{4}$/.test(sic))return null;
  const n=Number(sic);
  if(n>=100&&n<=999)return "Agriculture";
  if(n>=1000&&n<=1499)return "Mining";
  if(n>=1500&&n<=1799)return "Construction";
  if(n>=2000&&n<=3999)return "Manufacturing";
  if(n>=4000&&n<=4799)return "Transportation";
  if(n>=4800&&n<=4899)return "Communications";
  if(n>=4900&&n<=4999)return "Utilities";
  if(n>=5000&&n<=5199)return "Wholesale trade";
  if(n>=5200&&n<=5999)return "Retail trade";
  if(n>=6000&&n<=6799)return "Financial services";
  if(n>=7000&&n<=8999)return "Services";
  return null;
}
