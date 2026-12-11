import {describe,expect,it} from 'vitest';
import {lunaNotesFor} from './luna-symbol';

const base={publishedAt:'2026-12-10T12:00:00Z',generatedAt:'2026-12-10T13:00:00Z'};
describe('Luna notes for one stock',()=>{
 it('keeps single-event reviews that name the ticker',()=>{
  const notes=lunaNotesFor([{...base,key:'a',headline:'MU raises guidance',symbols:['MU'],source:'Alpaca News',impact:'Higher demand',risk:'Cycle turn',question:'Is supply rising?'}],'MU');
  expect(notes).toHaveLength(1);
  expect(notes[0]).toMatchObject({kind:'news',impact:'Higher demand',risk:'Cycle turn',question:'Is supply rising?',source:'Alpaca News'});
 });
 it('takes only the matching ticker lines from grouped shortlist reviews',()=>{
  const notes=lunaNotesFor([{...base,key:'g',headline:'Shortlist evidence review · ANF, MU',symbols:['ANF','MU'],kind:'verification',memberKeys:['x','y'],
   impact:'ANF: Margin gap\nMU: Peer gap',risk:'ANF: Retail slowdown\nMU: Pricing',question:'ANF: Inventory?\nMU: Capex?'}],'MU');
  expect(notes[0]).toMatchObject({kind:'verification',impact:'Peer gap',risk:'Pricing',question:'Capex?'});
  expect(JSON.stringify(notes)).not.toContain('Retail slowdown');
 });
 it('ignores other tickers, malformed rows and bad symbols',()=>{
  expect(lunaNotesFor([{...base,key:'a',symbols:['PG'],impact:'x',risk:'y',question:'z'}],'MU')).toEqual([]);
  expect(lunaNotesFor([null,{key:'b',symbols:['MU'],impact:'x'},{...base,key:'c',symbols:['MU']}],'MU')).toEqual([]);
  expect(lunaNotesFor('nope','MU')).toEqual([]);
  expect(lunaNotesFor([],'mu; drop')).toEqual([]);
 });
 it('returns the newest reviews first, at most three by default',()=>{
  const rows=[1,2,3,4].map(n=>({key:'k'+n,symbols:['MU'],publishedAt:base.publishedAt,generatedAt:'2026-12-0'+n+'T10:00:00Z',impact:'i'+n,risk:'r',question:'q'}));
  expect(lunaNotesFor(rows,'MU').map(n=>n.key)).toEqual(['k4','k3','k2']);
 });
});
