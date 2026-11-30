import {expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {FinnhubEvidenceCard,OwnerFinnhubEvidence} from './owner-finnhub-evidence';
import type {FinnhubEvidence} from '../lib/studio/finnhub-evidence';
const base={source:'Finnhub',sourceUrl:'https://finnhub.io/docs/api/quote',category:'quote',asOf:null,retrievedAt:null,rows:[]} satisfies Omit<FinnhubEvidence,'status'>;
it('offers explicit bounded group loading without implying data is connected',()=>{
 const html=renderToStaticMarkup(<OwnerFinnhubEvidence symbol="AAPL"/>);
 expect(html).toContain('Additional Finnhub evidence');
 expect(html).toContain('Load company metrics');
 expect(html).toContain('Load earnings');
 expect(html).toContain('Load insider evidence');
 expect(html).toContain('Load news');
 expect(html).toContain('Load quote and IPOs');
 expect(html).toContain('no score');
 expect(html).not.toContain('Verified live');
});
it('renders provider status, dates and null financial values distinctly',()=>{
 const html=renderToStaticMarkup(<FinnhubEvidenceCard evidence={{...base,status:'stale',asOf:'2026-11-27T21:00:00.000Z',retrievedAt:'2026-11-30T20:00:00.000Z',rows:[{id:'quote',label:'AAPL quote',date:'2026-11-27T21:00:00.000Z',fields:[{label:'Price',value:100,unit:'USD'},{label:'Day high',value:null,unit:'USD'}]}]}}/>);
 expect(html).toContain('Stale');
 expect(html).toContain('2026-11-27T21:00:00');
 expect(html).toContain('2026-11-30T20:00:00');
 expect(html).toContain('100 USD');
 expect(html).toContain('Unavailable');
 expect(html).toContain('not a verified IEX/SIP session price');
 expect(renderToStaticMarkup(<FinnhubEvidenceCard evidence={{...base,status:'denied'}}/>)).toContain('Access denied');
 expect(renderToStaticMarkup(<FinnhubEvidenceCard evidence={{...base,status:'empty'}}/>)).toContain('No records');
});
